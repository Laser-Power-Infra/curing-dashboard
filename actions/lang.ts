"use server";
// The language toggle in the top bar. Setting the cookie in a server action re-renders the page in the new language.
import { cookies } from "next/headers";

export async function setLang(form: FormData) {
  const lang = form.get("lang") === "hi" ? "hi" : "en";
  (await cookies()).set("lang", lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
}
