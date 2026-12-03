// Queue one test WhatsApp message: npx tsx --env-file=.env scripts/test-whatsapp.ts 919830600932 "Hello" [voice]
import { queueWhatsApp } from "@/services/alerts/send";

const [to, text = "Test message from the Curing Dashboard.", kind] = process.argv.slice(2);
if (!/^\d{8,15}$/.test(to ?? "")) throw new Error("Give the number as digits with country code, e.g. 919830600932");
const type = kind === "voice" ? "whatsapp_voice" : "whatsapp_text";
queueWhatsApp(to, text, type).then((id) => console.log(`Queued ${type} for ${to}, id ${id}`));
