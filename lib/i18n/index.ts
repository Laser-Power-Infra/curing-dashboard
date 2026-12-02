// Server side of the language switch: the `lang` cookie, read once per request.
import { cache } from "react";
import { cookies } from "next/headers";
import { translate, type Lang } from "./core";

export { translate, pick, say, type Lang, type T, type Msg } from "./core";

export const getLang = cache(async (): Promise<Lang> => ((await cookies()).get("lang")?.value === "hi" ? "hi" : "en"));

/** In a server component or action: const t = await getT(); t("Curing log") */
export const getT = cache(async () => translate(await getLang()));
