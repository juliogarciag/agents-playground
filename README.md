# agents-playground

A LangGraph-powered agent that uses Claude (Anthropic) to search for music via the Apple Music API using natural language.

## Features

- 🎵 Natural language music search (e.g., "sad songs", "happy music", "rock from the 80s")
- 🤖 LangGraph workflow with Claude (Anthropic) for intelligent query enhancement
- 🎼 **Personalized recommendations** based on your existing music library
- ✅ **Interactive song review** - reject songs you don't like and get instant replacements
- 🍎 Apple Music API integration with full song metadata
- 📝 Automatic playlist creation in the "playground" folder
- 🔐 Seamless browser-based authentication
- ⚡ Built with Bun for fast performance

## Prerequisites

1. **Apple Music API Credentials:**
   - Apple Team ID
   - Apple Key ID
   - Apple Music API Key file (`.p8` format)

2. **Anthropic API Key** (for Claude)

## Setup

1. Install dependencies:

   ```bash
   bun install
   ```

2. Copy the sample environment file and fill in your credentials:

   ```bash
   cp .env.sample .env
   ```

   Then edit `.env` with your actual values:
   - `APPLE_TEAM_ID` - Your Apple Developer Team ID
   - `APPLE_KEY_ID` - Your MusicKit Key ID
   - `ANTHROPIC_API_KEY` - Your Anthropic API key

3. Place your Apple Music API key file in the root directory:

   ```
   AuthKey_<YOUR_KEY_ID>.p8
   ```

   You can download this from the [Apple Developer Portal](https://developer.apple.com/account/resources/authkeys/list).

## Usage

Run the music search agent:

```bash
bun run start
```

The agent will prompt you:

```
What kind of music are you looking for? ▊
```

Enter your query (e.g., "sad songs", "happy workout music", "80s rock", "chill vibes") and the agent will:

1. Find some songs matching your query
2. Authenticate with Apple Music (if needed, opens browser)
3. Create a playlist in the **"playground"** folder
4. Display all results

### Example Output

```
┌  🎵 Music Search Agent
│
◆  What kind of music are you looking for?
│  happy workout music
└

◇  Authenticated
│
◇  Found 47 songs in your library
│
◇  Generated 10 song recommendations
│
┌  Generated Songs
│
│   1. Pharrell Williams — Happy
│   2. Mark Ronson feat. Bruno Mars — Uptown Funk
│   3. Justin Timberlake — Can't Stop the Feeling!
│  ...
└
│
◆  Would you like to reject any songs? (y/N)
│  Yes
│
◆  Select songs to reject (Space to select, Enter to confirm)
│  ◻ Pharrell Williams — Happy
│  ◻ Mark Ronson feat. Bruno Mars — Uptown Funk
│  ◼ Justin Timberlake — Can't Stop the Feeling!  [Selected]
└
│
◇  Generated 1 replacement
│
◇  Found 10 songs
│
◇  Creating playlist
│
◇  Created playlist: "Focus Flow - Study Vibes"
│
🎵 Found 10 songs for "chill vibes for studying":

1. Weightless
   Artist: Marconi Union
   Album: Weightless
   Duration: 8:09
   Genre: Alternative, Music
   URL: https://music.apple.com/...
   Preview: https://audio-ssl.itunes.apple.com/...

[... 9 more songs ...]

📝 Playlist Created:
   Name: Focus Flow - Study Vibes
   ID: p.abc123

└  ✨ Done! Check your Apple Music library.
```

## How It Works

The LangGraph workflow uses a smart approach to handle natural language queries:

1. **Authenticate** - Authenticates with Apple Music once (if needed) - token is reused throughout
2. **Fetch User Library** - Analyzes songs from your existing playlists (excluding the "playground" folder) to understand your music taste
3. **Generate Song List** - Claude generates a list of specific songs that match your intent, personalized based on your library (e.g., "sad songs" → ["Adele|Someone Like You", "Johnny Cash|Hurt", ...])
4. **Review Songs** - Shows you the generated songs and lets you reject ones you don't like (they'll be replaced instantly)
5. **Search Music** - Searches Apple Music for each specific song and collects the results
6. **Create Playlist** - Creates a playlist with an AI-generated name in the "playground" folder
7. **Format Results** - Displays the found songs with full metadata

```
START → authenticate → fetchUserLibrary → generateSongList → reviewSongs → searchMusic → savePlaylist → formatResults → END
```

### Interactive Song Review

After generating recommendations, you can:

- **Review the list** - See all 10 suggested songs before searching
- **Reject songs** - Use spacebar to select songs you don't want
- **Get replacements** - AI generates new songs that are different from the rejected ones
- **Skip review** - Just press N to proceed with all songs

This ensures your playlist only contains songs you actually want!

### Personalization

The agent analyzes up to 50 songs from your existing playlists to understand your music taste. This means:

- If you listen to a lot of indie folk, you'll get indie folk recommendations
- If you have EDM in your library, electronic suggestions will match your preferred style
- The more diverse your library, the more variety you'll get in recommendations

This approach works because Apple Music's API searches for specific song/artist names, not abstract concepts like "sad" or "happy".

## Apple Music Authentication

The agent **automatically handles authentication** for you:

**First Time:**

1. Run `bun run start`
2. A browser window opens automatically
3. Sign in with your Apple Music account
4. The agent continues and your token is cached

**Subsequent Runs:**

- Your cached token is used automatically
- No browser popup needed!
- Fast authentication in milliseconds

**Token Management:**

- Tokens are stored securely in `.token-cache.db` (gitignored)
- Tokens are valid for 1 year
- To re-authenticate, delete `.token-cache.db` and run again

All playlists are created in a **"playground"** folder in your Apple Music library for easy organization.

**Requirements:**

- Active **Apple Music subscription** (playlists require a subscription)
- Tokens are user-specific and grant access to your library only

## Project Structure

```
src/
├── apple/
│   ├── devtoken.ts    # JWT token generation for Apple Music
│   └── music.ts       # Apple Music API client
├── langgraph/
│   ├── state.ts       # Graph state definition
│   ├── nodes.ts       # Graph node implementations
│   ├── graph.ts       # Workflow graph definition
│   └── index.ts       # Public exports
└── index.ts           # Main entry point
```
