// The starter prompt the Getting Started page offers for pasting into a coding agent. One source:
// the page renders it into the static HTML and the copy button copies that rendered text.
// The skill path is where `@statebloom/view` ships it and where `create-statebloom` writes it.
import { SITE_URL } from './site-url.mjs';

export const AGENT_PROMPT = `I am building with StateBloom, a custom-elements and signals frontend runtime. Before you write any code:

1. Read the StateBloom skill at node_modules/@statebloom/view/skills/statebloom/SKILL.md (in a project made with create-statebloom, at .agents/skills/statebloom/SKILL.md).
2. Read the full docs at ${SITE_URL}/llms-full.txt.

Follow them over what you remember about Lit, React or Vue. Then ask me what I want to build.`;
