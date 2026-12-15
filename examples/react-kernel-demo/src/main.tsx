// Runnable entry: `pnpm -C examples/react-kernel-demo dev` serves index.html -> this module,
// mounting the React host. Not used by the Vitest suite (which imports TodoKernelField directly).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TodoKernelField } from './TodoKernelField.js';

const root = document.getElementById('root');
if (!root) throw new Error('react-kernel-demo: missing #root mount point');
createRoot(root).render(
  <StrictMode>
    <TodoKernelField />
  </StrictMode>
);
