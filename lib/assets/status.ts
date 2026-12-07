export function assetTestStatus(findings: { createdAt: Date | string; evidence?: unknown }[]): { status: "tested" | "untested"; lastTestedAt: Date | null } {
  // Exclude synthetic test results — they are test evidence, not genuine
  // vulnerability findings. Only genuine findings count toward "tested" status.
  const genuineFindings = findings.filter((f) => {
    const ev = f.evidence as { source?: string; result_type?: string } | undefined | null;
    return !(ev?.source === "synthetic_test_result" && ev?.result_type === "synthetic_test");
  });

  const tested = genuineFindings.length > 0;
  let lastTestedAt: Date | null = null;

  if (genuineFindings.length > 0) {
    const dates = genuineFindings.map(f => new Date(f.createdAt));
    lastTestedAt = new Date(Math.max(...dates.map(d => d.getTime())));
  }

  return {
    status: tested ? "tested" : "untested",
    lastTestedAt,
  };
}
