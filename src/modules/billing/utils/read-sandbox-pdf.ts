const maxPdfBytes = 10 * 1024 * 1024;

export async function readSandboxPdf(archive: Blob, documentNumber: string) {
  if (archive.size === 0 || archive.size > maxPdfBytes) return null;

  const { unzipSync } = await import("fflate");
  const bytes = new Uint8Array(await archive.arrayBuffer());
  const candidates: string[] = [];
  unzipSync(bytes, {
    filter: ({ name }) => {
      if (/\.pdf$/i.test(name)) candidates.push(name);
      return false;
    },
  });

  const expectedFilename = `${documentNumber}.pdf`.toLowerCase();
  const matching = candidates.filter((name) => name.split(/[/\\]/).pop()?.toLowerCase() === expectedFilename);
  const selected = matching.length === 1 ? matching[0] : candidates.length === 1 ? candidates[0] : null;
  if (!selected || candidates.filter((name) => name === selected).length !== 1) return null;

  const files = unzipSync(bytes, {
    filter: ({ name, originalSize, size }) =>
      name === selected && originalSize > 0 && originalSize <= maxPdfBytes && size <= bytes.length,
  });
  const pdf = files[selected];
  if (!pdf || pdf.length > maxPdfBytes || new TextDecoder().decode(pdf.subarray(0, 5)) !== "%PDF-") return null;

  return new Blob([Uint8Array.from(pdf)], { type: "application/pdf" });
}
