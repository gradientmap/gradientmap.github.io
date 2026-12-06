/** Shown instead of a tool when the browser has no WebGL2 (engine rule 13). */
export function WebGLMissing({ tool, message }: { tool: string; message: string }) {
  return (
    <main className="webgl-missing" role="alert">
      <h1>{tool} cannot start here</h1>
      <p>{message}</p>
      <a href="/">Back to Procedural Designs</a>
    </main>
  );
}
