import { ChatAnthropic } from "@langchain/anthropic";
import {
  searchSongs,
  createPlaylist,
  getUserPlaylistSongs,
} from "../apple/music";
import type { MusicSearchStateType } from "./state";
import { getUserToken } from "../auth-server";
import { tokenCache } from "../token-cache";
import * as p from "@clack/prompts";
import {
  MAX_SONGS_TO_GENERATE,
  MAX_SONGS_TO_SEARCH,
  USER_LIBRARY_FETCH_LIMIT,
  LIBRARY_CONTEXT_EXAMPLES,
  SONG_NUMBER_PADDING,
} from "../constants";
import { requireEnvVar } from "../utils";
import { z } from "zod";

const llm = new ChatAnthropic({
  model: "claude-sonnet-4-5",
  temperature: 0.7,
  maxTokens: 1024,
  apiKey: requireEnvVar(process.env.ANTHROPIC_API_KEY),
});

/**
 * Node 1: Authenticate with Apple Music (once)
 */
export async function authenticate(
  state: MusicSearchStateType,
): Promise<Partial<MusicSearchStateType>> {
  const spinner = p.spinner();

  try {
    // Check if we have a cached token
    const cachedToken = tokenCache.get("apple_music_user_token");
    if (cachedToken) {
      spinner.start("Using cached authentication");
      spinner.stop("✓ Authenticated (cached)");
      return { userToken: cachedToken };
    }

    spinner.start("Authenticating");

    const userToken = await getUserToken();

    spinner.stop("Authenticated");

    return { userToken };
  } catch (error) {
    spinner.stop("Authentication failed");
    p.log.error(
      `Failed to authenticate: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {
      error: `Authentication failed: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Node 2: Fetch songs from user's existing playlists
 */
export async function fetchUserLibrary(
  state: MusicSearchStateType,
): Promise<Partial<MusicSearchStateType>> {
  const spinner = p.spinner();

  try {
    spinner.start("Analyzing your music library");

    // Fetch songs from user's playlists using the already-authenticated token
    const userLibrarySongs = await getUserPlaylistSongs(
      state.userToken,
      USER_LIBRARY_FETCH_LIMIT,
    );

    if (userLibrarySongs.length > 0) {
      spinner.stop(`Found ${userLibrarySongs.length} songs in your library`);
    } else {
      spinner.stop("Using general recommendations");
    }

    return { userLibrarySongs };
  } catch (error) {
    spinner.stop("Skipping library analysis");
    return { userLibrarySongs: [] };
  }
}

/**
 * Node 3: Generate a list of specific songs that match the user's intent
 */
export async function generateSongList(
  state: MusicSearchStateType,
): Promise<Partial<MusicSearchStateType>> {
  const spinner = p.spinner();

  try {
    spinner.start("Generating song recommendations");

    // Build context from user's library
    let libraryContext = "";
    if (state.userLibrarySongs && state.userLibrarySongs.length > 0) {
      const exampleSongs = state.userLibrarySongs
        .slice(0, LIBRARY_CONTEXT_EXAMPLES)
        .map((s) => `"${s.name}" by ${s.artist}`)
        .join(", ");
      libraryContext = `\n\nThe user's library includes songs like: ${exampleSongs}. Try to recommend songs that match their existing taste when appropriate.`;
    }

    const prompt = `You are a music recommendation expert. The user wants to find songs based on their query.

User query: "${state.userQuery}"${libraryContext}

Generate a list of ${MAX_SONGS_TO_GENERATE} specific, well-known songs that match this request. For each song, provide it in the format "Artist Name|Song Title" (artist first, then pipe, then song).

Guidelines:
- For mood queries (sad, happy, chill, etc.), think of popular songs that evoke that mood
- For genre queries, pick iconic songs from that genre
- For artist queries, list their popular songs
- For decade queries, pick hits from that era
- If the user has a music library, prefer similar artists and styles they already enjoy
- Mix well-known classics with some popular recent songs when appropriate

Return ONLY a JSON array of strings, nothing else. Each string should be "Artist Name|Song Title".

Example format:
["Adele|Someone Like You", "Johnny Cash|Hurt", "Lord Huron|The Night We Met"]

Your response:`;

    // Use structured output to ensure valid JSON
    const structuredLlm = llm.withStructuredOutput(
      z.object({
        songs: z
          .array(z.string())
          .describe("Array of songs in format 'Artist Name|Song Title'"),
      }),
    );

    const response = await structuredLlm.invoke(prompt);
    const songSearchList = response.songs;

    if (!Array.isArray(songSearchList) || songSearchList.length === 0) {
      throw new Error("Invalid response format from LLM");
    }

    spinner.stop(`Generated ${songSearchList.length} song recommendations`);

    return { songSearchList };
  } catch (error) {
    spinner.stop("Failed to generate recommendations");
    const errorMsg = error instanceof Error ? error.message : String(error);
    p.log.error(errorMsg);
    return {
      error: `Failed to generate song list: ${errorMsg}`,
    };
  }
}

/**
 * Node 4: Review generated songs and allow user to reject ones they don't like
 */
export async function reviewSongs(
  state: MusicSearchStateType,
): Promise<Partial<MusicSearchStateType>> {
  try {
    if (!state.songSearchList || state.songSearchList.length === 0) {
      return {};
    }

    // Show the generated songs to the user
    // Parse and format songs to show artist first with clear separation
    const formattedSongs = state.songSearchList.map((song, i) => {
      // Format is "Artist Name|Song Title"
      const [artist, title] = song.split("|").map((s) => s.trim());

      if (artist && title) {
        return `${String(i + 1).padStart(SONG_NUMBER_PADDING, " ")}. ${artist} — ${title}`;
      } else {
        return `${String(i + 1).padStart(SONG_NUMBER_PADDING, " ")}. ${song}`;
      }
    });

    p.note(formattedSongs.join("\n"), "Generated Songs");

    const shouldReview = await p.confirm({
      message: "Would you like to reject any songs?",
      initialValue: false,
    });

    if (p.isCancel(shouldReview) || !shouldReview) {
      return {};
    }

    // Let user select songs to reject
    const toReject = await p.multiselect({
      message: "Select songs to reject (Space to select, Enter to confirm)",
      options: state.songSearchList.map((song, i) => {
        const [artist, title] = song.split("|").map((s) => s.trim());
        const label = artist && title ? `${artist} — ${title}` : song;
        return {
          value: i,
          label: label,
        };
      }),
      required: false,
    });

    if (
      p.isCancel(toReject) ||
      !Array.isArray(toReject) ||
      toReject.length === 0
    ) {
      return {};
    }

    const rejectedIndices = new Set(toReject as number[]);
    const rejectedSongs = state.songSearchList.filter((_, i) =>
      rejectedIndices.has(i),
    );

    const spinner = p.spinner();
    spinner.start(`Generating ${rejectedSongs.length} replacement songs`);

    // Generate replacements
    const libraryContext =
      state.userLibrarySongs && state.userLibrarySongs.length > 0
        ? `\n\nThe user's library includes songs like: ${state.userLibrarySongs
            .slice(0, LIBRARY_CONTEXT_EXAMPLES)
            .map((s) => `"${s.name}" by ${s.artist}`)
            .join(
              ", ",
            )}. Try to recommend songs that match their existing taste.`
        : "";

    const prompt = `You are a music recommendation expert. The user wants to find songs based on their query.

User query: "${state.userQuery}"${libraryContext}

The user rejected these songs: ${rejectedSongs.join(", ")}

Generate ${rejectedSongs.length} DIFFERENT specific, well-known songs that match the user's query but are NOT similar to the rejected songs. For each song, provide it in the format "Artist Name|Song Title" (artist first, then pipe, then song).

Guidelines:
- Make sure these are DIFFERENT from the rejected songs
- They should still match the user's original query
- Avoid similar artists or styles to the rejected songs
- If the user has a music library, prefer similar artists and styles they already enjoy

Return ONLY a JSON array of strings, nothing else. Each string should be "Artist Name|Song Title".

Example format:
["Adele|Someone Like You", "Johnny Cash|Hurt", "Lord Huron|The Night We Met"]

Your response:`;

    // Use structured output to ensure valid JSON
    const structuredLlm = llm.withStructuredOutput(
      z.object({
        songs: z
          .array(z.string())
          .describe("Array of songs in format 'Artist Name|Song Title'"),
      }),
    );

    const response = await structuredLlm.invoke(prompt);
    const replacements = response.songs;

    if (!Array.isArray(replacements)) {
      spinner.stop("Failed to generate replacements");
      return {};
    }

    // Replace rejected songs with new ones
    const newSongSearchList = [...state.songSearchList];
    let replacementIndex = 0;
    for (let i = 0; i < newSongSearchList.length; i++) {
      if (rejectedIndices.has(i) && replacementIndex < replacements.length) {
        const replacement = replacements[replacementIndex];
        if (replacement && typeof replacement === "string") {
          newSongSearchList[i] = replacement;
        }
        replacementIndex++;
      }
    }

    spinner.stop(`Generated ${replacements.length} replacements`);

    return { songSearchList: newSongSearchList };
  } catch (error) {
    p.log.error(
      `Failed to review songs: ${error instanceof Error ? error.message : String(error)}`,
    );
    return {};
  }
}

/**
 * Node 5: Search for each song in the list using the Apple Music API
 */
export async function searchMusic(
  state: MusicSearchStateType,
): Promise<Partial<MusicSearchStateType>> {
  let spinner: ReturnType<typeof p.spinner> | null = null;

  try {
    // Check for previous errors or missing data
    if (state.error) {
      return {}; // Skip if there was an error in a previous step
    }

    if (!state.songSearchList || state.songSearchList.length === 0) {
      p.log.error("No songs to search for");
      return {
        error: "No songs to search for",
      };
    }

    spinner = p.spinner();

    // Debug: Check if songs are in correct format
    const hasCorrectFormat = state.songSearchList.every((s) => s.includes("|"));
    if (!hasCorrectFormat) {
      p.log.warn(
        "Warning: Some songs may not be in correct 'Artist|Title' format",
      );
      console.log("Song list sample:", state.songSearchList.slice(0, 3));
    }

    spinner.start("Searching Apple Music");

    const allSongs: any[] = [];
    const seenIds = new Set<string>();
    let searchErrors = 0;

    // Search for each song
    for (let i = 0; i < state.songSearchList.length; i++) {
      const songQuery = state.songSearchList[i];
      if (!songQuery) continue;

      try {
        // Parse the format "Artist Name|Song Title" and search for "Song Title Artist Name"
        const [artist, title] = songQuery.split("|").map((s) => s.trim());
        const searchQuery = title && artist ? `${title} ${artist}` : songQuery;

        if (spinner) {
          spinner.message(
            `Searching: ${searchQuery} (${i + 1}/${state.songSearchList.length})`,
          );
        }

        const results = await searchSongs(searchQuery, "us");

        // Take the first result (most relevant) and avoid duplicates
        if (results.length > 0) {
          const song = results[0];
          if (song && !seenIds.has(song.id)) {
            allSongs.push(song);
            seenIds.add(song.id);
          }
        } else {
          // No results for this query, try with just the title
          if (title) {
            const titleOnlyResults = await searchSongs(title, "us");
            if (titleOnlyResults.length > 0) {
              const song = titleOnlyResults[0];
              if (song && !seenIds.has(song.id)) {
                allSongs.push(song);
                seenIds.add(song.id);
              }
            }
          }
        }

        // Stop if we have enough songs
        if (allSongs.length >= MAX_SONGS_TO_SEARCH) {
          break;
        }
      } catch (error) {
        searchErrors++;
        // Continue searching other songs
      }
    }

    if (searchErrors > 0) {
      p.log.warn(`${searchErrors} searches failed or returned no results`);
    }

    if (spinner) {
      spinner.stop(`Found ${allSongs.length} songs`);
    }

    return { songs: allSongs };
  } catch (error) {
    if (spinner) {
      spinner.stop("Failed to search Apple Music");
    }
    return {
      error: `Failed to search music: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}

/**
 * Node 6: Create an Apple Music playlist in the "playground" folder
 */
export async function createPlaylistNode(
  state: MusicSearchStateType,
): Promise<Partial<MusicSearchStateType>> {
  let spinner: ReturnType<typeof p.spinner> | null = null;

  try {
    // Check for previous errors or missing data
    if (state.error) {
      return {}; // Skip if there was an error in a previous step
    }

    if (!state.songs || state.songs.length === 0) {
      p.log.warn("No songs found to add to playlist");
      return {};
    }

    spinner = p.spinner();
    spinner.start("Creating playlist");

    // Generate playlist name and description using LLM
    const prompt = `Generate a creative playlist name and description for a playlist based on this query: "${state.userQuery}"

Return a JSON object with:
{
  "name": "Short, catchy playlist name (max 100 chars)",
  "description": "Brief description (max 200 chars)"
}

Return ONLY valid JSON, nothing else.`;

    // Use structured output to ensure valid JSON
    const structuredLlm = llm.withStructuredOutput(
      z.object({
        name: z.string().max(100).describe("Short, catchy playlist name"),
        description: z.string().max(200).describe("Brief playlist description"),
      }),
    );

    const response = await structuredLlm.invoke(prompt);
    const { name, description } = response;

    // Extract track IDs
    const trackIds = state.songs.map((song) => song.id);

    // Create the playlist using the already-authenticated token
    const playlistDataRaw = await createPlaylist(
      name,
      description,
      trackIds,
      state.userToken,
    );
    const playlistData: any = playlistDataRaw;

    const playlistInfo = {
      id: playlistData.data[0].id,
      name: name,
      url: playlistData.data[0].attributes?.url,
    };

    if (spinner) {
      spinner.stop(`Created playlist: "${name}"`);
    }

    return { playlistInfo };
  } catch (error) {
    if (spinner) {
      spinner.stop("Failed to create playlist");
    }
    p.log.error(`${error instanceof Error ? error.message : String(error)}`);
    return {};
  }
}

/**
 * Node 7: Format the results for display
 */
export async function formatResults(
  state: MusicSearchStateType,
): Promise<Partial<MusicSearchStateType>> {
  try {
    if (state.error) {
      return {
        formattedResults: `❌ Error: ${state.error}`,
      };
    }

    if (state.songs.length === 0) {
      return {
        formattedResults: `No songs found for "${state.userQuery}". Try a different search term.`,
      };
    }

    let output = `\n🎵 Found ${state.songs.length} songs for "${state.userQuery}":\n\n`;

    state.songs.forEach((song, index) => {
      const attrs = song.attributes;
      output += `${index + 1}. ${attrs.name}\n`;
      output += `   Artist: ${attrs.artistName}\n`;
      output += `   Album: ${attrs.albumName}\n`;
      output += `   Duration: ${Math.floor(attrs.durationInMillis / 1000 / 60)}:${String(Math.floor((attrs.durationInMillis / 1000) % 60)).padStart(2, "0")}\n`;
      output += `   Genre: ${attrs.genreNames.join(", ")}\n`;
      output += `   URL: ${attrs.url}\n`;
      if (attrs.previews && attrs.previews.length > 0) {
        output += `   Preview: ${attrs.previews[0].url}\n`;
      }
      output += `\n`;
    });

    // Add playlist info if created
    if (state.playlistInfo) {
      output += `\n📝 Playlist Created:\n`;
      output += `   Name: ${state.playlistInfo.name}\n`;
      output += `   ID: ${state.playlistInfo.id}\n`;
      if (state.playlistInfo.url) {
        output += `   URL: ${state.playlistInfo.url}\n`;
      }
    }

    return { formattedResults: output };
  } catch (error) {
    return {
      formattedResults: `❌ Failed to format results: ${error instanceof Error ? error.message : String(error)}`,
    };
  }
}
