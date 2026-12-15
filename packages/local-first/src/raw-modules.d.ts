// Ambient declaration for Vite's `?raw` import suffix (used by index.guard.test.ts to read a
// source file's text). This package builds with `"types": []`, so vite/client is not pulled in.
declare module '*?raw' {
  const content: string;
  export default content;
}
