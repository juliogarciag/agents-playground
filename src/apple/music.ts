import z from "zod";
import { createDeveloperToken } from "./devtoken";
import {
  APPLE_MUSIC_SEARCH_LIMIT,
  APPLE_MUSIC_PLAYLISTS_LIMIT,
  APPLE_MUSIC_TRACKS_PER_PLAYLIST_LIMIT,
  USER_LIBRARY_FETCH_LIMIT,
} from "../constants";

const artworkSchema = z.object({
  bgColor: z.string(),
  height: z.number(),
  textColor1: z.string(),
  textColor2: z.string(),
  textColor3: z.string(),
  textColor4: z.string(),
  url: z.string(),
  width: z.number(),
});

const playParamsSchema = z.object({
  id: z.string(),
  kind: z.string(),
});

const previewSchema = z.object({
  url: z.string(),
});

const songSchema = z.object({
  id: z.string(),
  type: z.string(),
  href: z.string(),
  attributes: z.object({
    albumName: z.string(),
    artistName: z.string(),
    artwork: artworkSchema,
    composerName: z.string().optional(),
    discNumber: z.number(),
    durationInMillis: z.number(),
    genreNames: z.array(z.string()),
    hasLyrics: z.boolean(),
    isAppleDigitalMaster: z.boolean(),
    isrc: z.string(),
    name: z.string(),
    playParams: playParamsSchema,
    previews: z.array(previewSchema),
    releaseDate: z.string(),
    trackNumber: z.number(),
    url: z.string(),
  }),
});

export type Song = z.infer<typeof songSchema>;

const searchResponseSchema = z.object({
  results: z.object({
    songs: z.object({
      href: z.string(),
      next: z.string().optional(),
      data: z.array(songSchema),
    }),
  }),
  meta: z.object({
    results: z.object({
      order: z.array(z.string()),
      rawOrder: z.array(z.string()),
    }),
  }),
});

const playlistFolderSchema = z.object({
  id: z.string(),
  type: z.literal("library-playlist-folders"),
  href: z.string(),
  attributes: z.object({
    dateAdded: z.string(),
    name: z.string(),
  }),
});

const playlistFoldersResponseSchema = z.object({
  data: z.array(playlistFolderSchema),
  meta: z.object({
    total: z.number(),
  }),
});

const createFolderResponseSchema = z.object({
  data: z.array(playlistFolderSchema),
});

// Apple Music Playlist Types
interface PlaylistArtwork {
  height: number | null;
  url: string;
  width: number | null;
}

interface PlaylistDescription {
  standard: string;
}

interface PlaylistPlayParams {
  id: string;
  isLibrary: boolean;
  kind: string;
  globalId?: string;
  versionHash?: string;
}

interface PlaylistAttributes {
  artwork?: PlaylistArtwork;
  canEdit: boolean;
  dateAdded?: string;
  description?: PlaylistDescription;
  hasCatalog: boolean;
  isPublic: boolean;
  lastModifiedDate: string;
  name?: string;
  playParams: PlaylistPlayParams;
}

interface Playlist {
  id: string;
  type: string;
  href: string;
  attributes: PlaylistAttributes;
  relationships?: {
    parent?: {
      data?: Array<{
        id: string;
        type: string;
        attributes?: {
          name?: string;
        };
      }>;
    };
  };
}

interface PlaylistsResponse {
  next?: string;
  data: Playlist[];
  meta: {
    total: number;
  };
}

const trackArtworkSchema = z.object({
  height: z.number(),
  url: z.string(),
  width: z.number(),
});

const trackPlayParamsSchema = z.object({
  catalogId: z.string(),
  id: z.string(),
  isLibrary: z.boolean(),
  kind: z.string(),
  reporting: z.boolean(),
  reportingId: z.string(),
});

const trackAttributesSchema = z.object({
  albumName: z.string(),
  artistName: z.string(),
  artwork: trackArtworkSchema,
  discNumber: z.number(),
  durationInMillis: z.number(),
  genreNames: z.array(z.string()),
  hasLyrics: z.boolean(),
  name: z.string(),
  playParams: trackPlayParamsSchema,
  releaseDate: z.string(),
  trackNumber: z.number(),
});

const trackSchema = z.object({
  id: z.string(),
  type: z.string(),
  href: z.string(),
  attributes: trackAttributesSchema,
});

const tracksResponseSchema = z.object({
  data: z.array(trackSchema),
  meta: z.object({
    total: z.number(),
  }),
});

const playlistSchema = z.object({
  id: z.string(),
  type: z.string(),
  href: z.string(),
  attributes: z.object({
    artwork: z
      .object({
        height: z.number().nullable(),
        url: z.string(),
        width: z.number().nullable(),
      })
      .optional(),
    canEdit: z.boolean(),
    dateAdded: z.string().optional(),
    description: z
      .object({
        standard: z.string(),
      })
      .optional(),
    hasCatalog: z.boolean(),
    isPublic: z.boolean(),
    lastModifiedDate: z.string(),
    name: z.string().optional(),
    playParams: z.object({
      id: z.string(),
      isLibrary: z.boolean(),
      kind: z.string(),
      globalId: z.string().optional(),
      versionHash: z.string().optional(),
    }),
  }),
  relationships: z
    .object({
      parent: z
        .object({
          data: z
            .array(
              z.object({
                id: z.string(),
                type: z.string(),
                attributes: z
                  .object({
                    name: z.string().optional(),
                  })
                  .optional(),
              }),
            )
            .optional(),
        })
        .optional(),
    })
    .optional(),
});

const createPlaylistResponseSchema = z.object({
  data: z.array(playlistSchema),
});

export async function searchSongs(query: string, storefront = "us") {
  const devToken = await createDeveloperToken();
  const url = new URL(
    `https://api.music.apple.com/v1/catalog/${storefront}/search`,
  );
  url.searchParams.set("term", query);
  url.searchParams.set("types", "songs");
  url.searchParams.set("limit", APPLE_MUSIC_SEARCH_LIMIT.toString());

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${devToken}` },
  });

  if (!res.ok) throw new Error(await res.text());
  const data = await res.json();
  return searchResponseSchema.parse(data).results.songs.data;
}

/**
 * Get or create the "playground" folder in the user's library
 */
async function getOrCreatePlaygroundFolder(userToken: string): Promise<string> {
  const devToken = await createDeveloperToken();

  // First, try to get all library playlist folders
  const foldersUrl =
    "https://api.music.apple.com/v1/me/library/playlist-folders";

  const foldersRes = await fetch(foldersUrl, {
    headers: {
      Authorization: `Bearer ${devToken}`,
      "Music-User-Token": userToken,
    },
  });

  if (foldersRes.ok) {
    const foldersDataRaw = await foldersRes.json();

    const foldersData = playlistFoldersResponseSchema.parse(foldersDataRaw);
    // Look for existing "playground" folder
    const playgroundFolder = foldersData.data.find(
      (folder) => folder.attributes.name.toLowerCase() === "playground",
    );

    if (playgroundFolder) {
      return playgroundFolder.id;
    }
  }

  // Create the playground folder if it doesn't exist
  const createFolderRes = await fetch(foldersUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${devToken}`,
      "Music-User-Token": userToken,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      attributes: {
        name: "playground",
      },
    }),
  });

  if (!createFolderRes.ok) {
    const errorText = await createFolderRes.text();
    throw new Error(`Failed to create playground folder: ${errorText}`);
  }

  const folderDataRaw = await createFolderRes.json();
  const folderData = createFolderResponseSchema.parse(folderDataRaw);

  const firstFolder = folderData.data[0];
  if (!firstFolder) {
    throw new Error(
      "Failed to create playground folder: No folder data returned",
    );
  }

  return firstFolder.id;
}

/**
 * Create a new playlist in the user's Apple Music library
 * Places the playlist in the "playground" folder
 *
 * @see https://developer.apple.com/documentation/applemusicapi/create-a-new-library-playlist
 */
/**
 * Get songs from the user's existing playlists (excluding playground folder)
 */
export async function getUserPlaylistSongs(
  userToken: string,
  limit: number = USER_LIBRARY_FETCH_LIMIT,
): Promise<Array<{ name: string; artist: string }>> {
  const devToken = await createDeveloperToken();

  // Get all library playlists
  const playlistsUrl = `https://api.music.apple.com/v1/me/library/playlists?limit=${APPLE_MUSIC_PLAYLISTS_LIMIT}`;

  const playlistsRes = await fetch(playlistsUrl, {
    headers: {
      Authorization: `Bearer ${devToken}`,
      "Music-User-Token": userToken,
    },
  });

  if (!playlistsRes.ok) {
    return [];
  }

  const playlistsData = (await playlistsRes.json()) as PlaylistsResponse;
  const playlists = playlistsData.data || [];

  const songs: Array<{ name: string; artist: string }> = [];
  const seenTracks = new Set<string>();

  // Get songs from each playlist (excluding playground folder)
  for (const playlist of playlists) {
    // Skip playlists in the playground folder
    if (
      playlist.attributes?.name?.toLowerCase() === "playground" ||
      playlist.relationships?.parent?.data?.[0]?.attributes?.name?.toLowerCase() ===
        "playground"
    ) {
      continue;
    }

    // Get tracks from this playlist
    const tracksUrl = `https://api.music.apple.com/v1/me/library/playlists/${playlist.id}/tracks?limit=${APPLE_MUSIC_TRACKS_PER_PLAYLIST_LIMIT}`;

    try {
      const tracksResponse = await fetch(tracksUrl, {
        headers: {
          Authorization: `Bearer ${devToken}`,
          "Music-User-Token": userToken,
        },
      });

      if (tracksResponse.ok) {
        const tracksDataRaw = await tracksResponse.json();
        const tracksData = tracksResponseSchema.parse(tracksDataRaw);

        const tracks = tracksData.data || [];

        for (const track of tracks) {
          const trackKey = `${track.attributes?.name}|${track.attributes?.artistName}`;

          if (!seenTracks.has(trackKey) && track.attributes?.name) {
            songs.push({
              name: track.attributes.name,
              artist: track.attributes.artistName || "Unknown",
            });
            seenTracks.add(trackKey);

            if (songs.length >= limit) {
              return songs;
            }
          }
        }
      }
    } catch (error) {
      // Continue to next playlist
      continue;
    }

    if (songs.length >= limit) {
      break;
    }
  }

  return songs;
}

export async function createPlaylist(
  playlistName: string,
  description: string,
  trackIds: string[],
  userToken: string,
) {
  const devToken = await createDeveloperToken();

  // Get or create the playground folder
  const folderId = await getOrCreatePlaygroundFolder(userToken);

  const url = "https://api.music.apple.com/v1/me/library/playlists";

  const body = {
    attributes: {
      name: playlistName,
      description: description,
    },
    relationships: {
      tracks: {
        data: trackIds.map((id) => ({
          id: id,
          type: "songs",
        })),
      },
      parent: {
        data: [
          {
            id: folderId,
            type: "library-playlist-folders",
          },
        ],
      },
    },
  };

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${devToken}`,
      "Music-User-Token": userToken,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(
      `Failed to create playlist: ${res.status} ${res.statusText} - ${errorText}`,
    );
  }

  const dataRaw = await res.json();
  const data = createPlaylistResponseSchema.parse(dataRaw);
  return data;
}
