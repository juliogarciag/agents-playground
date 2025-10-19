import { createMusicSearchGraph } from "./langgraph";
import * as p from "@clack/prompts";

console.log("");
p.intro("🎵 Music Search Agent");

// Prompt user for query
const userQuery = await p.text({
  message: "What kind of music are you looking for?",
  placeholder: "e.g., sad songs, happy workout music, 80s rock...",
  validate: (value) => {
    if (!value) return "Please enter a search query";
  },
});

if (p.isCancel(userQuery)) {
  p.cancel("Operation cancelled");
  process.exit(0);
}

console.log("");

// Create the music search graph
const graph = createMusicSearchGraph();

// Run the graph
const result = await graph.invoke({
  userQuery: userQuery as string,
});

// Display results
console.log(result.formattedResults);

p.outro("✨ Done! Check your Apple Music library.");

// Exit cleanly
process.exit(0);
