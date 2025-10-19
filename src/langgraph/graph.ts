import { StateGraph } from "@langchain/langgraph";
import { MusicSearchState } from "./state";
import {
  authenticate,
  fetchUserLibrary,
  generateSongList,
  reviewSongs,
  searchMusic,
  createPlaylistNode,
  formatResults,
} from "./nodes";

/**
 * Create the music search workflow graph
 *
 * Flow: START -> authenticate -> fetchUserLibrary -> generateSongList -> reviewSongs -> searchMusic -> savePlaylist -> formatResults -> END
 */
export function createMusicSearchGraph() {
  const workflow = new StateGraph(MusicSearchState)
    // Add nodes
    .addNode("authenticate", authenticate)
    .addNode("fetchUserLibrary", fetchUserLibrary)
    .addNode("generateSongList", generateSongList)
    .addNode("reviewSongs", reviewSongs)
    .addNode("searchMusic", searchMusic)
    .addNode("savePlaylist", createPlaylistNode)
    .addNode("formatResults", formatResults)
    // Define edges
    .addEdge("__start__", "authenticate")
    .addEdge("authenticate", "fetchUserLibrary")
    .addEdge("fetchUserLibrary", "generateSongList")
    .addEdge("generateSongList", "reviewSongs")
    .addEdge("reviewSongs", "searchMusic")
    .addEdge("searchMusic", "savePlaylist")
    .addEdge("savePlaylist", "formatResults")
    .addEdge("formatResults", "__end__");

  // Compile the graph
  return workflow.compile();
}
