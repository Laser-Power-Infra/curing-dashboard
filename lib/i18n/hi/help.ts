// How to use (app/(app)/help/page.tsx).
const help: Record<string, string> = {
  "A short guide for the plant team.": "Plant टीम के लिए छोटी गाइड।",

  // Drum journey
  "Drum journey and alert triggers": "Drum का सफ़र और alert कब जाता है",
  "Every drum moves through seven stages – the same steps as the bar on every drum card. On the right: the WhatsApp alert that goes out when that stage is late (one per person, per drum, per level).":
    "हर drum सात कदमों से गुज़रता है – वही कदम जो हर drum card की पट्टी पर हैं। दाईं ओर: वह WhatsApp alert जो उस कदम में देर होने पर जाता है (हर व्यक्ति, हर drum, हर level पर एक)।",
  "Drum unloaded": "Drum उतारा",
  "Sioplas 3 or 4 · time from ERP": "Sioplas 3 या 4 · समय ERP से",
  "6-hour clock starts": "6 घंटे की घड़ी शुरू",
  "Unload time from ERP / SFG dashboard": "Unload time ERP / SFG dashboard से",
  "Loaded in curing tank": "Curing tank में डाला",
  "Within 6 h of unload": "उतरने के 6 घंटे के अंदर",
  "Not in tank: escalation ladder": "Tank में नहीं: escalation सीढ़ी",
  "6 h Kuntal · 8 h Mukesh · 12 h Kamlesh + MD": "6 घंटे Kuntal · 8 घंटे Mukesh · 12 घंटे Kamlesh + MD",
  "Curing running": "Curing चल रही",
  "Recipe hours · tank ≥ 90 °C": "Recipe के घंटे · tank ≥ 90 °C",
  "Under-cured / temp low / no end time": "कम curing / temp कम / end time नहीं",
  "Kuntal + Mukesh · next day MD": "Kuntal + Mukesh · अगले दिन MD",
  "Test due = end + wait hours": "Test बाकी = end + इंतज़ार के घंटे",
  "Pravatranjan · next shift Mukesh": "Pravatranjan · अगली shift Mukesh",
  "Hot set test": "Hot set test",
  "Lab enters Pass / Fail": "Lab Pass / Fail भरता है",
  "Test result late": "Test का नतीजा देर से",
  "+2 h Suvajit · +6 h Mukesh · +24 h MD": "+2 घंटे Suvajit · +6 घंटे Mukesh · +24 घंटे MD",
  "Passed (Fail → re-cure)": "Pass हो गया (Fail → re-cure)",
  "Fail = hold, new curing row": "Fail = hold, नई curing row",
  "Test failed": "Test fail हुआ",
  "Suvajit + Mukesh · no re-cure 24 h → MD": "Suvajit + Mukesh · 24 घंटे में re-cure नहीं → MD",
  "Requisition → Sent": "Requisition → भेजा",
  "Kharagpur → Polypark": "Kharagpur → Polypark",
  "Passed, requisition not raised": "Pass, requisition नहीं बना",
  "Prasenjit, Mukesh, Kamlesh, Kuntal · 48 h MD": "Prasenjit, Mukesh, Kamlesh, Kuntal · 48 घंटे MD",

  // The limit rule
  "The {limit} rule": "{limit} का नियम",
  "in curing within {limit} of unloading": "उतरने के {limit} के अंदर curing में होना चाहिए",

  // Statuses
  "What each status means": "हर स्थिति का मतलब",
  "Drum is unloaded from the line. It is not in curing yet, but still within {limit}.": "Drum line से उतर गया है। अभी curing में नहीं है, पर अभी {limit} के अंदर है।",
  "More than {limit} since unload and still no curing entry. Load it and enter it now.": "उतरे {limit} से ज़्यादा हो गए और अभी तक curing entry नहीं। अभी tank में डालें और entry करें।",
  "Curing has started and has not ended yet.": "Curing शुरू हो गई है और अभी ख़त्म नहीं हुई।",
  "Curing has ended. The hot set test is not entered yet.": "Curing ख़त्म हो गई। Hot set test अभी नहीं भरा गया।",
  "No test result {grace} after the test was due.": "Test के समय के {grace} बाद भी test का नतीजा नहीं।",
  "The hot set test failed. The drum is on hold. It must be re-cured and pass before it can be sent.": "Hot set test fail हुआ। Drum hold पर है। भेजने से पहले उसे फिर से curing करके pass होना होगा।",
  "The hot set test passed. The drum is ready to go to Polypark.": "Hot set test pass हुआ। Drum Polypark जाने के लिए तैयार है।",
  "The drum is on a transfer requisition, not yet dispatched.": "Drum transfer requisition पर है, अभी भेजा नहीं गया।",
  "The drum has been dispatched to Polypark.": "Drum Polypark भेज दिया गया है।",
  "The dashboard cannot tell which curing entry belongs to which drum. A person must link them.": "Dashboard नहीं बता सकता कि कौन सी curing entry किस drum की है। किसी व्यक्ति को इन्हें जोड़ना होगा।",
  "Compact or bare conductor. It is not cured, so it is left out of every list and count.": "Compact या bare conductor। इसकी curing नहीं होती, इसलिए यह हर सूची और गिनती से बाहर है।",
  "Missing drum tracker: the drum did go into curing, but more than {limit} after unload.": "Missing drum tracker: drum curing में गया, पर उतरने के {limit} से ज़्यादा बाद।",
  "Missing drum tracker: the drum went into curing within {limit}.": "Missing drum tracker: drum {limit} के अंदर curing में गया।",
  "Curing ended before the approved hours of the recipe.": "Recipe के approved घंटों से पहले curing ख़त्म हुई।",
  "There is no approved recipe in use for this compound and product.": "इस compound और product के लिए कोई approved recipe चालू नहीं है।",
  "time unknown": "समय पता नहीं",
  "We know the date the drum was unloaded but not the time. The {limit} check cannot be done for it, so it never shows as Missing and no alert is sent. It still needs its curing entry.":
    "Drum उतरने की तारीख पता है पर समय नहीं। इसका {limit} check नहीं हो सकता, इसलिए यह कभी Missing नहीं दिखता और कोई alert नहीं जाता। इसकी curing entry फिर भी ज़रूरी है।",

  // Steps
  "Enter a curing row (curing team)": "Curing row भरें (curing टीम)",
  "New curing entry": "नई curing entry",
  "Choose the drum from the list of drums waiting for curing. Check the drum no, line and unload time. The same drum no can come twice in a day, so pick the right one.":
    "Curing के इंतज़ार वाले drums की सूची से drum चुनें। Drum no, line और unload time जाँच लें। एक ही drum no दिन में दो बार आ सकता है, इसलिए सही वाला चुनें।",
  "Choose the tank or autoclave and the compound. The start time is now; change it if curing started earlier.": "Tank या autoclave और compound चुनें। Start time अभी का है; अगर curing पहले शुरू हुई तो उसे बदलें।",
  "The approved hours and the expected end time are shown from the recipe. Save.": "Approved घंटे और अंदाज़न end time recipe से दिखते हैं। Save करें।",
  "End curing (curing team)": "Curing ख़त्म करें (curing टीम)",
  "Enter the end time and the visual check.": "End time और visual check भरें।",
  "Enter a hot set test (lab)": "Hot set test भरें (lab)",
  "Result: Pass or Fail": "Result: Pass या Fail",
  "Fail puts the drum on hold. It must be cured again (a new curing row) and tested again.": "Fail होने पर drum hold पर जाता है। उसकी फिर से curing (नई curing row) और फिर से test होना चाहिए।",
  "Enter a boiler reading (boiler team)": "Boiler reading भरें (boiler टीम)",
  "Choose the boiler, enter temperature and pressure, and save. One reading for each boiler in each shift.": "Boiler चुनें, temperature और pressure भरें, और save करें। हर shift में हर boiler की एक reading।",
  "Raise a requisition (transfer team)": "Requisition बनाएँ (transfer टीम)",
  "Failed drums are shown separately and cannot be ticked.": "Fail drums अलग दिखते हैं और उन पर tick नहीं हो सकता।",

  // Alerts table
  "Who gets which WhatsApp alert, and when": "किसे कौन सा WhatsApp alert, कब जाता है",
  "No alert levels are set up yet.": "अभी कोई alert level सेट नहीं है।",
  Alert: "Alert",

  // Test mode
  "Test mode": "Test mode",
  ON: "चालू",
  OFF: "बंद",

  // Whole sentences with {slots} for links, chips and bold words
  "Every insulated core or covered conductor drum from Sioplas 3 and 4 must be {rule}. If it is not, it shows as {chip} on {link} and WhatsApp alerts start. A drum stays on that list until it has a curing entry. Nothing is ever deleted.":
    "Sioplas 3 और 4 का हर insulated core या covered conductor drum {rule}। अगर नहीं है, तो वह {link} पर {chip} दिखता है और WhatsApp alerts शुरू हो जाते हैं। Drum उस सूची में तब तक रहता है जब तक उसकी curing entry न हो। कुछ भी कभी delete नहीं होता।",
  "Open {link} and tap {button}.": "{link} खोलें और {button} दबाएँ।",
  "In {link}, find the drum that is {chip} and tap {button}.": "{link} में वह drum ढूँढें जो {chip} है और {button} दबाएँ।",
  "If the hours are less than the approved hours you will see an {chip} warning before you save. Hours, deviation and the test due time are worked out by the dashboard. You never type them.":
    "अगर घंटे approved घंटों से कम हैं तो save करने से पहले {chip} की चेतावनी दिखेगी। घंटे, अंतर और test का समय dashboard ख़ुद निकालता है। आपको ये कभी नहीं भरने।",
  "Open {link}. Drums are listed by test due time; overdue ones are marked.": "{link} खोलें। Drums test के समय के हिसाब से लगे हैं; देर वाले मार्क हैं।",
  "Enter the sample end, readings and {result}. The result you enter is final. The dashboard does not work it out from the percentages.":
    "Sample end, readings और {result} भरें। आप जो नतीजा भरते हैं वही अंतिम है। Dashboard इसे प्रतिशत से नहीं निकालता।",
  "Open {link}. Today and the current shift are already chosen.": "{link} खोलें। आज और अभी की shift पहले से चुनी हुई है।",
  "A red {missing} box means that shift ended with no reading. Tap the box to fill it.": "लाल {missing} box का मतलब वह shift बिना reading के ख़त्म हुई। भरने के लिए box दबाएँ।",
  "Open {link}. It lists passed drums, oldest first.": "{link} खोलें। इसमें pass हुए drums हैं, सबसे पुराने पहले।",
  "Tick the drums that are going and tap {button}. You get a requisition number; open it to print or share.":
    "जो drums जा रहे हैं उन पर tick करें और {button} दबाएँ। आपको requisition number मिलेगा; print या share करने के लिए उसे खोलें।",
  "When the drums leave Kharagpur, tap {button}. All drums on it become {chip}.": "जब drums Kharagpur से निकलें, तो {button} दबाएँ। इसके सभी drums {chip} हो जाते हैं।",
  "Each person gets one message per drum per level. Alerts stop as soon as the problem is fixed, for example when the drum gets its curing entry. Every message is listed on {link}.":
    "हर व्यक्ति को हर drum, हर level पर एक message मिलता है। समस्या ठीक होते ही alerts रुक जाते हैं, जैसे drum की curing entry होने पर। हर message {link} पर दर्ज है।",
  "Test mode is {state} now. While it is on, WhatsApp alerts go only to the test numbers and start with [TEST]; plant staff and the MD do not get them. It is switched off only after the MD has seen the test results and approved live alerts.":
    "Test mode अभी {state} है। चालू रहने पर WhatsApp alerts सिर्फ़ test numbers पर जाते हैं और [TEST] से शुरू होते हैं; plant staff और MD को नहीं मिलते। MD के test नतीजे देखकर live alerts approve करने के बाद ही इसे बंद किया जाता है।",
};
export default help;
