// The KGP HT Core Transfer Card as an A4 PDF, laid out like the MD's template (KGP_HT_Core_Transfer_Card_template.html).
// Colours: blue #1c3a6b and orange #c2410c only. Rows never split across pages; a section that runs on repeats its
// title with "(continued)" and its column headings (guide §8).
import path from "node:path";
import { Document, Font, Page, Path, StyleSheet, Svg, Text, View, renderToBuffer, type Styles } from "@react-pdf/renderer";
import type { CardModel } from "@/lib/transfer-card";

const BLUE = "#1c3a6b";
const ORANGE = "#c2410c";
// Noto Sans has the "·" and "–" of the template; its "→" is drawn (the font has no arrow). Files ship with the app (next.config.ts).
const fonts = path.join(process.cwd(), "assets", "fonts");
Font.register({ family: "Noto", fonts: [{ src: path.join(fonts, "NotoSans-Regular.ttf") }, { src: path.join(fonts, "NotoSans-Bold.ttf"), fontWeight: "bold" }] });
Font.registerHyphenationCallback((w) => [w]); // never break words with a hyphen

const s = StyleSheet.create({
  page: { padding: 28, fontFamily: "Noto", fontSize: 9, color: "#111" },
  top: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 2, borderBottomColor: BLUE, paddingBottom: 4, marginBottom: 6, fontSize: 9, color: BLUE, fontWeight: "bold" },
  h1: { fontSize: 16, color: BLUE, fontWeight: "bold" },
  sub: { fontSize: 9.5, color: "#333", marginBottom: 4 },
  forBox: { alignSelf: "flex-start", borderWidth: 1, borderColor: BLUE, color: BLUE, fontWeight: "bold", paddingVertical: 2, paddingHorizontal: 8, fontSize: 9, marginBottom: 9 },
  lorry: { borderWidth: 2.5, borderColor: ORANGE, color: ORANGE, fontWeight: "bold", fontSize: 13, padding: 8, marginBottom: 10 },
  h2: { backgroundColor: BLUE, color: "#fff", fontSize: 10.5, fontWeight: "bold", paddingVertical: 4, paddingHorizontal: 8, marginTop: 8 },
  row: { flexDirection: "row", borderLeftWidth: 1, borderColor: "#8a94a6" },
  cell: { borderRightWidth: 1, borderBottomWidth: 1, borderColor: "#8a94a6", paddingVertical: 2.5, paddingHorizontal: 4, fontSize: 8 },
  th: { backgroundColor: "#e8ecf3", color: BLUE, fontWeight: "bold" },
  tot: { backgroundColor: "#f1f3f7", fontWeight: "bold" },
  act: { borderWidth: 2.5, borderColor: ORANGE, marginTop: 9 },
  actH: { backgroundColor: ORANGE, color: "#fff", fontWeight: "bold", fontSize: 10.5, paddingVertical: 5, paddingHorizontal: 8 },
  actTh: { backgroundColor: "#fbe9e0", color: "#7a2a08", fontWeight: "bold" },
  foot: { marginTop: 9, fontSize: 7.5, color: "#444" },
});

type Col = { w: string; right?: boolean };
const S1: Col[] = [{ w: "4%" }, { w: "17%" }, { w: "12%" }, { w: "16%" }, { w: "8%" }, { w: "8%", right: true }, { w: "11%" }, { w: "9%", right: true }, { w: "15%" }];
const S2: Col[] = [{ w: "4%" }, { w: "32%" }, { w: "16%" }, { w: "9%" }, { w: "8%", right: true }, { w: "8%" }, { w: "12%" }, { w: "11%" }];
const ACT: Col[] = [{ w: "22%" }, { w: "58%" }, { w: "20%" }];

function Row({ cols, cells, style, fixed }: { cols: Col[]; cells: (string | number)[]; style?: Styles[string]; fixed?: boolean }) {
  return (
    <View style={s.row} wrap={false} fixed={fixed}>
      {cols.map((c, i) => (
        <Text key={i} style={[s.cell, { width: c.w, textAlign: c.right ? "right" : "left" }, style ?? {}]}>{String(cells[i] ?? "")}</Text>
      ))}
    </View>
  );
}

/** A section: title and column headings repeat on every page it runs onto. */
// shortcut: "(continued)" is shown on any page after the first, which is right while section 1 fits on page 1 (a handful of drums); if section 1 itself ever runs past page 1, section 2's first title would also read "(continued)".
function Section({ title, cols, head, rows, total, empty }: { title: string; cols: Col[]; head: string[]; rows: (string | number)[][]; total: (string | number)[]; empty: string }) {
  return (
    <View>
      <View fixed wrap={false}>
        <Text style={s.h2} render={({ pageNumber }) => (pageNumber > 1 ? `${title} (continued)` : title)} />
        <Row cols={cols} cells={head} style={s.th} />
      </View>
      {rows.length ? rows.map((r, i) => <Row key={i} cols={cols} cells={r} />) : (
        <View style={s.row} wrap={false}><Text style={[s.cell, { width: "100%" }]}>{empty}</Text></View>
      )}
      <Row cols={cols} cells={total} style={s.tot} />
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
        <Text style={s.h1}>KGP HT Core Transfer Card</Text>
        <View style={[s.sub, { flexDirection: "row", alignItems: "center" }]}>
          <Text>Kharagpur </Text>
          <Svg width={10} height={7} viewBox="0 0 10 7"><Path d="M0 3.5 H8.5 M6 1 L9 3.5 L6 6" stroke="#333" strokeWidth={0.9} fill="none" /></Svg>
          <Text> Poly Park · core km</Text>
        </View>
        <Text style={s.forBox}>For: Logistics · Sioplas &amp; curing head</Text>
        <Text style={s.lorry}>{m.lorry}</Text>

        <Section
          title="1. Transfer today · Passed – ready to send"
          cols={S1}
          head={["#", "Party", "Prod order", "Core", "Drum no", "Core km", "Passed at", "Waiting (h)", "Lorry no · loading time"]}
          rows={m.s1.map((r) => [r.i, r.party, r.order, r.core, r.drum, r.km, r.passed, r.wait, ""])}
          total={["", `Total · ${m.s1Drums} drums`, "", "", "", m.s1Km, "", "", ""]}
          empty="Nil today"
        />
        <Section
          title="2. Next to transfer · not yet passed"
          cols={S2}
          head={["#", "Party", "Core", "Drum no", "Core km", "Made on", "Status", "Curing start"]}
          rows={m.s2.map((r) => [r.i, r.party, r.core, r.drum, r.km, r.made, r.status, r.start])}
          total={["", `Total · ${m.s2Drums} drums`, "", "", m.s2Km, "", "", ""]}
          empty="Nil"
        />

        {/* The action box and the footer stay together, so the footer never sits alone on a page. */}
        <View wrap={false}>
        <View style={s.act}>
          <Text style={s.actH}>ACTION REQUIRED</Text>
          <Row cols={ACT} cells={["Who", "Action", "By when"]} style={s.actTh} />
          <Row cols={ACT} cells={["Nilanjana", "Place lorry · section 1 drums · enter lorry no and loading time", m.cardDate]} />
          <Row cols={ACT} cells={["Kuntal", "Enter curing end and hot set result · section 2 drums", "Same shift"]} />
          <Row cols={ACT} cells={["Mukesh · Devika", "Load section 1 drums · ERP transfer entry · mark Sent", m.cardDate]} />
          <Row cols={ACT} cells={["Shambhu · Jayanta", "Priority · if section 1 is more than one lorry", m.cardDate]} />
        </View>
        <Text style={s.foot}>Follow only the latest version · Source: Curing Dashboard · Generated {m.generatedAt}</Text>
        </View>
      </Page>
    </Document>
  );
}

export const renderCardPdf = (m: CardModel) => renderToBuffer(<CardPdf m={m} />);
