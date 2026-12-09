// The KGP HT Core Transfer Card as an A4 PDF, laid out like the MD's template v2 (KGP_HT_Core_Transfer_Card_template_v2.html), columns as in the fix spec of 09-Dec-2026.
// The top line and the ACTION REQUIRED box are on every page. Colours: blue #1c3a6b and orange #c2410c only.
// Rows never split across pages; a table that runs on repeats its column headings (guide v2 §4.7).
import path from "node:path";
import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer, type Styles } from "@react-pdf/renderer";
import { drums, type CardModel } from "@/lib/transfer-card";

const BLUE = "#1c3a6b";
const ORANGE = "#c2410c";
// Noto Sans has the "·" and "–" of the template; its "→" is drawn (the font has no arrow). Files ship with the app (next.config.ts).
const fonts = path.join(process.cwd(), "assets", "fonts");
Font.register({ family: "Noto", fonts: [{ src: path.join(fonts, "NotoSans-Regular.ttf") }, { src: path.join(fonts, "NotoSans-Bold.ttf"), fontWeight: "bold" }] });
Font.registerHyphenationCallback((w) => [w]); // never break words with a hyphen

const s = StyleSheet.create({
  // Top and bottom padding keep the body clear of the header and of the ACTION REQUIRED box, which sit on every page.
  page: { paddingTop: 58, paddingBottom: 150, paddingHorizontal: 31, fontFamily: "Noto", fontSize: 9.5, color: "#111" },
  top: { position: "absolute", top: 26, left: 31, right: 31, flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderBottomColor: BLUE, paddingBottom: 3, fontSize: 10, color: BLUE, fontWeight: "bold" },
  sub: { color: "#444", marginTop: 4, marginBottom: 3 },
  forLine: { fontWeight: "bold", marginBottom: 8 },
  lorry: { borderLeftWidth: 5, borderLeftColor: ORANGE, backgroundColor: "#fdeee6", color: ORANGE, fontWeight: "bold", fontSize: 13.5, paddingVertical: 7, paddingHorizontal: 10, marginBottom: 6 },
  h2: { fontSize: 10.5, color: BLUE, fontWeight: "bold", marginTop: 9, marginBottom: 4 },
  row: { flexDirection: "row" },
  cell: { borderBottomWidth: 0.6, borderBottomColor: "#c9d1dd", paddingVertical: 2.5, paddingHorizontal: 3, fontSize: 7.6 },
  th: { backgroundColor: BLUE, color: "#fff", fontWeight: "bold", borderBottomWidth: 0 },
  tot: { fontWeight: "bold", borderTopWidth: 1.2, borderTopColor: BLUE },
  fail: { color: ORANGE, fontWeight: "bold" },
  bottom: { position: "absolute", bottom: 22, left: 31, right: 31 },
  act: { borderWidth: 1.2, borderColor: ORANGE },
  actH: { backgroundColor: ORANGE, color: "#fff", fontWeight: "bold", fontSize: 8, paddingVertical: 2, paddingHorizontal: 6 },
  actCell: { borderBottomWidth: 0, borderTopWidth: 0.5, borderTopColor: "#ddd", paddingVertical: 2, paddingHorizontal: 6 },
  actTh: { color: ORANGE, fontWeight: "bold", borderTopWidth: 0 },
  foot: { marginTop: 3, fontSize: 7, color: "#555" },
});

type Col = { w: string; right?: boolean };
const S1: Col[] = [{ w: "3%" }, { w: "14%" }, { w: "11%" }, { w: "13%" }, { w: "7%" }, { w: "13%" }, { w: "7%", right: true }, { w: "10%" }, { w: "7%", right: true }, { w: "15%" }];
const S2: Col[] = [{ w: "3%" }, { w: "12%" }, { w: "10%" }, { w: "13%" }, { w: "7%" }, { w: "13%" }, { w: "6%", right: true }, { w: "7%" }, { w: "12%" }, { w: "8%" }, { w: "9%" }];
const ACT: Col[] = [{ w: "18%" }, { w: "69%" }, { w: "13%" }];

type Cell = string | number | { text: string; style: Styles[string] };
function Row({ cols, cells, style, fixed }: { cols: Col[]; cells: Cell[]; style?: Styles[string][]; fixed?: boolean }) {
  return (
    <View style={s.row} wrap={false} fixed={fixed}>
      {cols.map((c, i) => {
        const v = cells[i] ?? "";
        const own = typeof v === "object" ? v.style : {};
        return <Text key={i} style={[s.cell, { width: c.w, textAlign: c.right ? "right" : "left" }, ...(style ?? []), own]}>{typeof v === "object" ? v.text : String(v)}</Text>;
      })}
    </View>
  );
}

/** A section: its column headings repeat on every page it runs onto (guide §4.7). */
function Section({ title, cols, head, rows, total, empty }: { title: string; cols: Col[]; head: string[]; rows: Cell[][]; total: Cell[]; empty: string }) {
  return (
    <View>
      <Text style={s.h2} minPresenceAhead={40}>{title}</Text>
      <Row cols={cols} cells={head} style={[s.th]} fixed />
      {rows.length ? rows.map((r, i) => <Row key={i} cols={cols} cells={r} />) : (
        <View style={s.row} wrap={false}><Text style={[s.cell, { width: cols[0].w }]}> </Text><Text style={[s.cell, { flex: 1 }]}>{empty}</Text></View>
      )}
      <Row cols={cols} cells={total} style={[s.tot]} />
    </View>
  );
}

export function CardPdf({ m }: { m: CardModel }) {
  return (
    <Document title={`KGP HT Core Transfer Card ${m.cardDate} Rev ${m.rev}`} author="Curing Dashboard">
      <Page size="A4" style={s.page}>
        <View style={s.top} fixed>
          <Text>KGP HT Core Transfer Card · {m.cardDate} · Rev {m.rev}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
        <View style={[s.sub, { flexDirection: "row", alignItems: "center" }]}>
          <Text>Kharagpur </Text>
          <Svg width={10} height={7} viewBox="0 0 10 7" style={{ marginRight: 2 }}><Path d="M0 3.5 H8.5 M6 1 L9 3.5 L6 6" stroke="#444" strokeWidth={0.9} fill="none" /></Svg>
          <Text> Poly Park · core km</Text>
        </View>
        <Text style={s.forLine}>For: <Text style={{ color: ORANGE }}>Logistics · Sioplas &amp; curing head</Text></Text>
        <Text style={s.lorry}>{m.lorry}</Text>

        <Section
          title="1. Transfer today · Hot Set passed · still at Kharagpur"
          cols={S1}
          head={["#", "Party", "Prod order", "Core", "Drum no", "Drum size", "Core km", "Passed at", "Waiting (h)", "Lorry no · loading time"]}
          rows={m.s1.map((r) => [r.i, r.party, r.order, r.core, r.drum, r.size, r.km, r.passed, r.wait, ""])}
          total={["", `Total · ${drums(m.s1Drums)}`, "", "", "", "", m.s1Km, "", "", ""]}
          empty="Nil today"
        />
        <Section
          title="2. Next to transfer · still at Kharagpur · not yet passed"
          cols={S2}
          head={["#", "Party", "Prod order", "Core", "Drum no", "Drum size", "Core km", "Made on", "Status", "Curing start", "Expected ready"]}
          rows={m.s2.map((r) => [r.i, r.party, r.order, r.core, r.drum, r.size, r.km, r.made, r.orange ? { text: r.status, style: s.fail } : r.status, r.start, r.ready])}
          total={["", `Total · ${drums(m.s2Drums)}${m.s2ToConfirm ? ` · ${m.s2ToConfirm} to confirm` : ""}`, "", "", "", "", m.s2Km, "", "", "", ""]}
          empty="Nil"
        />

        <View style={s.bottom} fixed>
          <View style={s.act}>
            <Text style={s.actH}>ACTION REQUIRED</Text>
            <Row cols={ACT} cells={["Who", "Action", "By when"]} style={[s.actCell, s.actTh]} />
            <Row cols={ACT} cells={["Nilanjana", "Place lorry · section 1 drums · enter lorry no and loading time", m.cardDate]} style={[s.actCell]} />
            <Row cols={ACT} cells={["Kuntal", "Curing end and hot set result · section 2 drums · confirm drum numbers where asked", "Same shift"]} style={[s.actCell]} />
            <Row cols={ACT} cells={["Mukesh · Devika", "Load section 1 drums · ERP transfer entry · mark Sent", m.cardDate]} style={[s.actCell]} />
            <Row cols={ACT} cells={["Shambhu · Jayanta", "Priority · if section 1 is more than one lorry", m.cardDate]} style={[s.actCell]} />
          </View>
          <Text style={s.foot}>Follow only the latest version · Source: Drum Register · Curing Dashboard · {m.erpChecked ? "ERP stock check" : "ERP stock check not connected"} · Data time {m.dataTime} · Generated {m.generatedAt}</Text>
        </View>
      </Page>
    </Document>
  );
}

export const renderCardPdf = (m: CardModel) => renderToBuffer(<CardPdf m={m} />);
