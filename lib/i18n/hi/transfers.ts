// Ready to send / requisition pages and their actions.
const transfers: Record<string, string> = {
  "Failed hot set – must be re-cured and pass before it can be sent": "Hot set fail – भेजने से पहले दोबारा curing और pass ज़रूरी",
  "Select drum {no}": "Drum {no} चुनें",
  Send: "भेजें",
  "Party / Item": "Party / Item",
  "Passed at": "Pass कब हुआ",
  "Waiting since pass": "Pass के बाद से इंतज़ार",
  "Drums that passed the hot set test and are waiting to go from Kharagpur to Polypark. Oldest first.":
    "Hot set test में pass drum जो Kharagpur से Polypark जाने का इंतज़ार कर रहे हैं। पुराने पहले।",
  "{n} drum": "{n} drum",
  "{n} drums": "{n} drum",
  "No drums in this age group.": "इस उम्र के group में कोई drum नहीं।",
  "No passed drums are waiting to be sent right now.": "अभी कोई pass drum भेजे जाने का इंतज़ार नहीं कर रहा।",
  "Raise requisition": "Requisition बनाएँ",
  "Raise a transfer requisition for the ticked drums?": "Tick किए drum के लिए transfer requisition बनाएँ?",
  "On hold – cannot be sent": "Hold पर – भेजे नहीं जा सकते",
  "No failed drums on hold.": "कोई fail drum hold पर नहीं।",
  "Why it cannot be sent": "क्यों नहीं भेज सकते",
  "Open requisitions": "खुली requisitions",
  "No open requisitions.": "कोई खुली requisition नहीं।",
  "Raised {at} by {by}": "{at} को {by} ने बनाई",
  "Print / share": "Print / share",
  "Mark dispatched": "Dispatch हुआ mark करें",
  "Mark {req} as dispatched? All {n} drums on it will be marked Sent. This cannot be undone.":
    "{req} को dispatch हुआ mark करें? इसके सभी {n} drum भेजे गए mark होंगे। यह वापस नहीं होगा।",
  "Cancel requisition": "Requisition रद्द करें",
  "Cancel {req}? Its drums go back to the ready list.": "{req} रद्द करें? इसके drum वापस ready list में जाएँगे।",
  "Recently dispatched": "हाल में dispatch हुए",
  "Nothing dispatched yet.": "अभी कुछ dispatch नहीं हुआ।",
  "Sent on": "भेजा गया",
  Requisition: "Requisition",
  // [id] print page
  Back: "वापस",
  Print: "Print",
  "Transfer requisition {req}": "Transfer requisition {req}",
  "Kharagpur → Polypark · cured and hot set passed drums": "Kharagpur → Polypark · curing हुए और hot set pass drum",
  Raised: "बनाई गई",
  "Raised by": "किसने बनाई",
  Dispatched: "Dispatch हुआ",
  "No drums on this requisition.": "इस requisition पर कोई drum नहीं।",
  "No drums on this requisition – it was cancelled and its drums went back to the ready list.":
    "इस requisition पर कोई drum नहीं – यह रद्द हुई और इसके drum वापस ready list में गए।",
  Total: "कुल",
  // actions/transfers.ts
  "Tick at least one drum first.": "पहले कम से कम एक drum tick करें।",
  "Some of the ticked drums can no longer be sent (failed, already sent or already on a requisition). Nothing was raised – refresh the page and tick again.":
    "Tick किए कुछ drum अब नहीं भेजे जा सकते (fail, पहले से भेजे गए या पहले से requisition पर)। कुछ नहीं बना – page refresh करके फिर tick करें।",
  "Requisition {req} raised for {n} drum.": "{n} drum के लिए requisition {req} बन गई।",
  "Requisition {req} raised for {n} drums.": "{n} drum के लिए requisition {req} बन गई।",
  "Could not get a free requisition number. Please try again.": "खाली requisition number नहीं मिला। फिर कोशिश करें।",
  "This requisition is no longer open.": "यह requisition अब खुली नहीं है।",
  "This requisition has no drums on it.": "इस requisition पर कोई drum नहीं है।",
  "Drum {nos} no longer has a Pass result and cannot be sent. Cancel this requisition and raise a new one.":
    "Drum {nos} का result अब Pass नहीं है, इसे भेजा नहीं जा सकता। यह requisition रद्द करके नई बनाएँ।",
  "{req} marked dispatched.": "{req} dispatch हुआ mark हो गया।",
  "{req} cancelled. Its drums are back in the ready list.": "{req} रद्द हो गई। इसके drum वापस ready list में हैं।",
};
export default transfers;
