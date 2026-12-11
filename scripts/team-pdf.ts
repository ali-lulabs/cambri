/** Builds the "new accounts" PDF that `npm run team` hands to the manager. */

export type AccountRow = { name: string; role: string; email: string; password: string };

const W = ["24%", "14%", "38%", "24%"];

export async function writeAccountsPdf(
  file: string,
  opts: { company: string; siteUrl: string; createdOn: string; accounts: AccountRow[] },
) {
  // Loaded here, not at the top: the PDF library is ESM-only and this script runs as CommonJS.
  const { createElement: h } = await import("react");
  const { Document, Page, StyleSheet, Text, View, renderToFile } = await import("@react-pdf/renderer");
  const s = StyleSheet.create({
    page: { padding: 36, fontSize: 10, fontFamily: "Helvetica", color: "#0f172a" },
    title: { fontSize: 18, fontFamily: "Helvetica-Bold" },
    sub: { marginTop: 4, color: "#475569" },
    warn: { marginTop: 10, padding: 8, backgroundColor: "#fef3c7", color: "#78350f" },
    table: { marginTop: 14, borderWidth: 1, borderColor: "#cbd5e1" },
    row: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#e2e8f0" },
    head: { backgroundColor: "#f1f5f9", fontFamily: "Helvetica-Bold" },
    cell: { padding: 6 },
    mono: { fontFamily: "Courier-Bold", fontSize: 11 },
    foot: { marginTop: 12, color: "#475569" },
  });
  const cells = (values: string[], mono = false) =>
    values.map((v, i) => h(Text, { key: i, style: [s.cell, { width: W[i] }, mono && i === 3 ? s.mono : {}] }, v));
  const doc = h(
    Document,
    { title: "New accounts" },
    h(
      Page,
      { size: "A4", style: s.page },
      h(Text, { style: s.title }, `${opts.company}: new accounts`),
      h(Text, { style: s.sub }, `Created on ${opts.createdOn}. Sign in at ${opts.siteUrl}`),
      h(Text, { style: s.warn }, "Confidential. Give each person only their own line, then delete or lock away this file."),
      h(
        View,
        { style: s.table },
        h(View, { style: [s.row, s.head] }, ...cells(["Name", "Role", "Email (sign-in)", "Password"])),
        ...opts.accounts.map((a) =>
          h(View, { key: a.email, style: s.row, wrap: false }, ...cells([a.name, a.role, a.email, a.password], true)),
        ),
      ),
      h(Text, { style: s.foot }, "Passwords are case-sensitive. They contain no 0, O, 1, l or I, to avoid mix-ups."),
    ),
  );
  await renderToFile(doc, file);
}
