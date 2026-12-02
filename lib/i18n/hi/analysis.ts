// Failure analysis page.
const analysis: Record<string, string> = {
  "Possible reasons for each failed drum, and fail % by group.": "हर fail drum के संभावित कारण, और group के हिसाब से fail %।",
  Period: "अवधि",
  "{n} days": "{n} दिन",
  "These are *possible* reasons, not proof: {fails} of {n} first tests failed in the last {days} days. Patterns firm up as data grows. Rows marked “Check entry” are kept out of the percentages until Suvajit confirms the result.":
    "ये *संभावित* कारण हैं, सबूत नहीं: पिछले {days} दिन में {n} पहले test में से {fails} fail हुए। Data बढ़ने के साथ pattern साफ़ होंगे। “Check entry” वाली rows तब तक % में नहीं गिनी जातीं जब तक Suvajit result confirm न करें।",
  "Failed drums – possible reasons (last {days} days)": "Fail drum – संभावित कारण (पिछले {days} दिन)",
  "No failed or doubtful test in the last {days} days.": "पिछले {days} दिन में कोई fail या शक वाला test नहीं।",
  "Lot / Drum": "Lot / Drum",
  "Possible reasons": "संभावित कारण",
  "retest, cycle {n}": "retest, cycle {n}",
  "No concern found": "कोई कमी नहीं मिली",
  "– check material age / batch": "– material की उम्र / batch देखें",
  "Fail % by group": "Group के हिसाब से fail %",
  "No tests in this period.": "इस अवधि में कोई test नहीं।",
  "of {n} drums": "{n} drum में से",
  "The group with the highest fail % is red; the others are blue. Fail % = failed first tests ÷ first tests in that group (retest row: all tests of that kind).":
    "सबसे ज़्यादा fail % वाला group लाल है; बाकी नीले। Fail % = fail हुए पहले test ÷ उस group के पहले test (retest row: उस तरह के सभी test)।",
  "Weekly first-test pass rate": "हफ़्तेवार पहले test का pass rate",
  "Weekly first-test pass rate: {weeks}": "हफ़्तेवार पहले test का pass rate: {weeks}",
  "no tests": "कोई test नहीं",
  "W1 starts {from}, W{last} is the current week. First tests per week: {counts}.": "W1 {from} से शुरू, W{last} यह हफ़्ता है। हर हफ़्ते पहले test: {counts}।",
  "Material age / batch is now asked in the curing entry; it appears above once drums with it are tested.":
    "Material की उम्र / batch अब curing entry में पूछा जाता है; ऐसे drum test होने पर यह ऊपर दिखेगा।",
  // Groups and their values
  "Steam vs water": "Steam या पानी",
  Loading: "Loading",
  "Material age / batch": "Material की उम्र / batch",
  "First test vs retest": "पहला test या retest",
  "Loaded after {h} h": "{h} घंटे के बाद load",
  "Loaded within {h} h": "{h} घंटे के अंदर load",
  "Approved recipe": "Approved recipe",
  "First test": "पहला test",
  Retest: "Retest",
};
export default analysis;
