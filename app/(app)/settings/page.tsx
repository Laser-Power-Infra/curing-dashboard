// Masters & Settings (guide 6.10, 3.13). Staff (anyone with a role) can read; each form needs its own permission.
import type { ReactNode } from "react";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { can, isStaff, viewer, type SessionUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { fmtDateTime, fmtDuration, toIstInput } from "@/lib/format";
import { Banner, Card, Chip, EmptyState, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { StatusChip } from "@/components/ui/server";
import { Role } from "@/generated/prisma/enums";
import { parseRoles } from "@/lib/roles";
import { TRIGGER_LABEL } from "@/lib/alert-labels";
import { ActionForm } from "@/components/action-form";
import { getT } from "@/lib/i18n";
import { approveRecipe, saveEscalationRule, savePerson, saveRecipe, saveSettings, saveShift, saveUnit, saveUser, setRecipeState, setTestMode } from "@/actions/settings";

const TABS = [
  { key: "general", label: "Settings" },
  { key: "escalation", label: "Escalation matrix" },
  { key: "people", label: "People" },
  { key: "recipes", label: "Recipes" },
  { key: "users", label: "Users" },
  { key: "units", label: "Tanks & boilers" },
];
const ROLE_LABEL: Record<Role, string> = {
  MD: "MD", PRODUCTION_HEAD: "Production head", CURING: "Curing team", LAB: "Lab", BOILER: "Boiler",
  PLANNING: "Planning", TRANSFER: "Transfer", ADMIN: "Admin", VIEWER: "Viewer",
};

function Check({ name, value, label, defaultChecked }: { name: string; value?: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="size-5" />
      {label}
    </label>
  );
}

/** One row of a master list: the summary is always readable, the form opens only for people who may edit. */
async function Item({ summary, editable, children }: { summary: ReactNode; editable: boolean; children?: ReactNode }) {
  const row = "flex min-h-11 flex-wrap items-center gap-2 px-3 py-2 text-sm";
  if (!editable) return <div className={`${row} border-t border-slate-100 first:border-t-0`}>{summary}</div>;
  return (
    <details className="border-t border-slate-100 first:border-t-0">
      <summary className={`${row} cursor-pointer hover:bg-slate-50`}>{summary}<span className="ml-auto text-xs text-blue-700 underline">{(await getT())("Edit")}</span></summary>
      <div className="border-t border-slate-100 bg-slate-50 p-3">{children}</div>
    </details>
  );
}
const List = ({ children }: { children: ReactNode }) => <div className="rounded-lg border border-slate-200 bg-white">{children}</div>;
const Add = ({ label, children }: { label: string; children: ReactNode }) => (
  <details className="mb-4 rounded-lg border border-slate-200 bg-white">
    <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-blue-700">+ {label}</summary>
    <div className="border-t border-slate-100 p-3">{children}</div>
  </details>
);
const Grid = ({ children }: { children: ReactNode }) => <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
const Id = ({ id }: { id: string }) => <input type="hidden" name="id" value={id} />;
const Limits = async ({ edit, children }: { edit: boolean; children: ReactNode }) =>
  edit ? <ActionForm action={saveSettings} submit={(await getT())("Save settings")}>{children}</ActionForm> : <>{children}</>;
const NoEdit = async ({ who }: { who: string }) => {
  const t = await getT();
  return <p className="mb-3 text-sm text-slate-600">{t("You can read this page. Only {who} can change it.", { who: t(who) })}</p>;
};
/** Bold the *starred* parts of a translated sentence. */
const bold = (s: string) => s.split("*").map((p, i) => (i % 2 ? <strong key={i}>{p}</strong> : p));

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [user, sp, t] = await Promise.all([viewer(), searchParams, getT()]);
  // Holds staff names, phone numbers and emails, so guests and role-less sign-ups do not see it.
  if (!isStaff(user)) return <PageHeader title={t("Settings")} sub={t("Only staff with a role can open Settings. Sign in, or ask an Admin to give your account a role.")} />;
  const tab = TABS.find((x) => x.key === sp.tab)?.key ?? "general";
  return (
    <>
      <PageHeader title={t("Settings")} sub={t("Limits, shift timings, who gets which alert, people, recipes and users. Every change is recorded.")} />
      <nav aria-label={t("Settings sections")} className="mb-4 flex gap-1 overflow-x-auto">
        {TABS.map((x) => (
          <Link
            key={x.key}
            href={`/settings?tab=${x.key}`}
            aria-current={x.key === tab ? "page" : undefined}
            className={`flex min-h-11 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap ${x.key === tab ? "bg-blue-50 text-blue-800" : "text-slate-700 hover:bg-slate-100"}`}
          >
            {t(x.label)}
          </Link>
        ))}
      </nav>
      {tab === "general" && <General user={user} />}
      {tab === "escalation" && <Escalation user={user} />}
      {tab === "people" && <People user={user} />}
      {tab === "recipes" && <Recipes user={user} />}
      {tab === "users" && <Users user={user} />}
      {tab === "units" && <Units user={user} />}
    </>
  );
}

async function General({ user }: { user: SessionUser }) {
  const [s, shifts, t] = await Promise.all([getSettings(), prisma.shiftDef.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }), getT()]);
  const edit = can(user, "settings");
  const hours: [string, string, number, string][] = [
    ["rules.curingStartLimitHours", "Curing start limit (hours)", s.curingStartLimitHours, "A drum must be in curing within this many hours of unload."],
    ["rules.testOverdueGraceHours", "Test overdue after (hours)", s.testOverdueGraceHours, "No result this long after the test is due = Test overdue."],
    ["rules.curingLogSilenceHours", "Curing log silence (hours)", s.curingLogSilenceHours, "No new curing entry for this long while a line runs = alert."],
    ["rules.lineRunningWindowHours", "Line running window (hours)", s.lineRunningWindowHours, "A line counts as running if a drum was unloaded within this time."],
    ["data.staleFeedHours", "Drum feed is old after (hours)", s.staleFeedHours, "Shows the data warning when the drum feed is older than this."],
  ];
  return (
    <div className="grid gap-4">
      {!edit && <NoEdit who="an Admin" />}
      <Card title={t("Test mode")}>
        {s.testMode ? (
          <>
            <p className="mb-3 text-sm text-slate-800"><Chip tone="amber">{t("Test mode is ON")}</Chip> {t("WhatsApp alerts go only to the test numbers below and are labelled [TEST].")}</p>
            {edit && (
              <ActionForm
                action={setTestMode}
                submit={t("Switch test mode OFF")}
                variant="danger"
                confirm={t("Switch test mode OFF? From now on the dashboard sends REAL WhatsApp messages to plant staff and the MD. The MD must have approved this first.")}
              >
                <input type="hidden" name="mode" value="off" />
                <Banner tone="red">
                  {bold(t("Switching test mode OFF sends *real WhatsApp messages to plant staff and the MD*. The MD must see the test results and approve this first."))}
                </Banner>
                <Check name="mdApproved" label={t("The MD has approved switching on live WhatsApp alerts")} />
              </ActionForm>
            )}
          </>
        ) : (
          <>
            <p className="mb-3 text-sm text-slate-800"><Chip tone="green">{t("Live")}</Chip> {t("WhatsApp alerts go to plant staff and the MD.")}</p>
            {edit && (
              <ActionForm action={setTestMode} submit={t("Switch test mode ON")} variant="secondary">
                <input type="hidden" name="mode" value="on" />
              </ActionForm>
            )}
          </>
        )}
      </Card>

      <Card title={t("Limits and alerts")}>
        {/* Without the permission the same fields are shown, disabled and with no save button. */}
        <Limits edit={edit}>
          <fieldset disabled={!edit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {hours.map(([key, label, value, hint]) => (
              <Field key={key} id={key} label={t(label)} hint={t(hint)}>
                <Input id={key} name={key} type="number" inputMode="decimal" step="0.25" min="0.25" max="720" required defaultValue={value} />
              </Field>
            ))}
            <Field id="ui.ageingBucketsHours" label={t("Ageing buckets (hours)")} hint={t("Rising numbers with commas, e.g. 24, 48, 72.")}>
              <Input id="ui.ageingBucketsHours" name="ui.ageingBucketsHours" required defaultValue={s.ageingBucketsHours.join(", ")} />
            </Field>
            <Field id="alerts.maxSendAttempts" label={t("Send attempts before Failed")} hint={t("How many times a WhatsApp message is tried.")}>
              <Input id="alerts.maxSendAttempts" name="alerts.maxSendAttempts" type="number" inputMode="numeric" step="1" min="1" max="10" required defaultValue={s.maxSendAttempts} />
            </Field>
            <Field id="alerts.enabledFrom" label={t("Alerts start from (IST)")} hint={t("Only drums unloaded on or after this create alerts. Blank = no alerts at all.")}>
              <Input id="alerts.enabledFrom" name="alerts.enabledFrom" type="datetime-local" defaultValue={toIstInput(s.alertsEnabledFrom)} />
            </Field>
            <Field id="alerts.testNumbers" label={t("Test WhatsApp numbers")} hint={t("One per line, with + and country code, e.g. +917001275745. Used while test mode is on.")}>
              <Textarea id="alerts.testNumbers" name="alerts.testNumbers" rows={3} defaultValue={s.testNumbers.join("\n")} />
            </Field>
          </fieldset>
        </Limits>
      </Card>

      <Card title={t("Shift timings (IST)")}>
        {shifts.some((x) => !x.confirmed) && <Banner>{t("Some shift timings are not confirmed by the plant yet.")}</Banner>}
        <List>
          {shifts.map((x) => (
            <Item key={x.id} editable={edit} summary={<><strong>{x.name}</strong> {x.startTime}–{x.endTime} <Chip tone={x.confirmed ? "green" : "amber"}>{t(x.confirmed ? "Confirmed" : "Not confirmed")}</Chip></>}>
              <ActionForm action={saveShift} submit={t("Save shift")}>
                <Id id={x.id} />
                <Grid>
                  <Field id={`s-${x.id}`} label={t("Start (HH:mm)")}><Input id={`s-${x.id}`} name="startTime" type="time" required defaultValue={x.startTime} /></Field>
                  <Field id={`e-${x.id}`} label={t("End (HH:mm)")} hint={t("The night shift may end the next morning.")}><Input id={`e-${x.id}`} name="endTime" type="time" required defaultValue={x.endTime} /></Field>
                  <Check name="confirmed" label={t("Timings confirmed by the plant")} defaultChecked={x.confirmed} />
                </Grid>
              </ActionForm>
            </Item>
          ))}
        </List>
      </Card>
    </div>
  );
}

async function Escalation({ user }: { user: SessionUser }) {
  const [rules, persons] = await Promise.all([
    prisma.escalationRule.findMany({ include: { recipients: true }, orderBy: [{ trigger: "asc" }, { level: "asc" }] }),
    prisma.person.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const t = await getT();
  const edit = can(user, "settings");
  if (!rules.length) return <EmptyState>{t("No escalation levels are set up yet.")}</EmptyState>;
  return (
    <>
      {!edit && <NoEdit who="an Admin" />}
      <List>
        {rules.map((r) => (
          <Item
            key={r.id}
            editable={edit}
            summary={
              <>
                <strong>{t(TRIGGER_LABEL[r.trigger])}</strong> <Chip tone="blue">{t("Level {n}", { n: r.level })}</Chip>
                <span>{r.delayMinutes ? t("after {d}", { d: fmtDuration(r.delayMinutes / 60) }) : t("immediately")} → {r.recipients.map((p) => p.name).join(", ") || t("nobody")}</span>
                {!r.active && <Chip>{t("Off")}</Chip>}
              </>
            }
          >
            <ActionForm action={saveEscalationRule} submit={t("Save level")}>
              <Id id={r.id} />
              <Grid>
                <Field id={`d-${r.id}`} label={t("Delay (hours)")} hint={t("0 = immediately. Counted from the unload, the test due time, the event or the shift end.")}>
                  <Input id={`d-${r.id}`} name="delayHours" type="number" inputMode="decimal" step="0.25" min="0" max="720" required defaultValue={r.delayMinutes / 60} />
                </Field>
                <Field id={`t-${r.id}`} label={t("Description")}><Input id={`t-${r.id}`} name="description" required defaultValue={r.description} /></Field>
                <Check name="active" label={t("This level is on")} defaultChecked={r.active} />
              </Grid>
              <fieldset className="mt-2">
                <legend className="text-sm font-medium text-slate-800">{t("Who gets the message")}</legend>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3">
                  {persons.map((p) => (
                    <Check key={p.id} name="recipients" value={p.id} label={p.whatsapp ? p.name : t("{name} (no WhatsApp number)", { name: p.name })} defaultChecked={r.recipients.some((x) => x.id === p.id)} />
                  ))}
                </div>
              </fieldset>
            </ActionForm>
          </Item>
        ))}
      </List>
    </>
  );
}

async function PersonFields({ p }: { p?: { id: string; name: string; role: string | null; whatsapp: string | null; email: string | null; active: boolean } }) {
  const t = await getT();
  const k = p?.id ?? "new";
  return (
    <Grid>
      {p && <Id id={p.id} />}
      <Field id={`n-${k}`} label={t("Name")}><Input id={`n-${k}`} name="name" required defaultValue={p?.name} /></Field>
      <Field id={`r-${k}`} label={t("Role")}><Input id={`r-${k}`} name="role" defaultValue={p?.role ?? ""} /></Field>
      <Field id={`w-${k}`} label={t("WhatsApp number")} hint={t("With + and country code, e.g. +917001275745.")}>
        <Input id={`w-${k}`} name="whatsapp" type="tel" pattern="\+\d{10,15}" defaultValue={p?.whatsapp ?? ""} />
      </Field>
      <Field id={`m-${k}`} label={t("Email")}><Input id={`m-${k}`} name="email" type="email" defaultValue={p?.email ?? ""} /></Field>
      {p && <Check name="active" label={t("Active (gets alerts)")} defaultChecked={p.active} />}
    </Grid>
  );
}

async function People({ user }: { user: SessionUser }) {
  const [persons, t] = await Promise.all([prisma.person.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }] }), getT()]);
  const edit = can(user, "masters");
  return (
    <>
      {!edit && <NoEdit who="the production head, planning or an Admin" />}
      {edit && <Add label={t("Add a person")}><ActionForm reset action={savePerson} submit={t("Add person")}><PersonFields /></ActionForm></Add>}
      {!persons.length ? <EmptyState>{t("No people yet.")}</EmptyState> : (
        <List>
          {persons.map((p) => (
            <Item
              key={p.id}
              editable={edit}
              summary={<><strong>{p.name}</strong><span className="text-slate-600">{p.role ?? "–"}</span>{p.whatsapp ? <span className="tabular-nums">{p.whatsapp}</span> : <Chip tone="amber">{t("No WhatsApp number")}</Chip>}{!p.active && <Chip>{t("Inactive")}</Chip>}</>}
            >
              <ActionForm action={savePerson} submit={t("Save person")}><PersonFields p={p} /></ActionForm>
            </Item>
          ))}
        </List>
      )}
    </>
  );
}

async function Recipes({ user }: { user: SessionUser }) {
  const [recipes, products] = await Promise.all([
    prisma.curingRecipe.findMany({ include: { product: true }, orderBy: [{ status: "asc" }, { compound: "asc" }] }),
    prisma.product.findMany({ where: { active: true, isCuringItem: true }, orderBy: { name: "asc" } }),
  ]);
  const t = await getT();
  const edit = can(user, "masters");
  const approve = can(user, "approveRecipe");
  const fields = (r?: (typeof recipes)[number]) => {
    const k = r?.id ?? "new";
    return (
      <Grid>
        {r && <Id id={r.id} />}
        <Field id={`c-${k}`} label={t("Compound")}><Input id={`c-${k}`} name="compound" required defaultValue={r?.compound} /></Field>
        <Field id={`p-${k}`} label={t("Product")}>
          <Select id={`p-${k}`} name="productId" required defaultValue={r?.productId ?? ""}>
            <option value="">{t("Choose…")}</option>
            {r && !products.some((p) => p.id === r.productId) && <option value={r.productId}>{r.product.name}</option>}
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field id={`y-${k}`} label={t("Curing type")} hint={t("For example Tank, Autoclave, Steam.")}><Input id={`y-${k}`} name="curingType" required defaultValue={r?.curingType} /></Field>
        <Field id={`h-${k}`} label={t("Approved curing hours")}>
          <Input id={`h-${k}`} name="approvedCuringHrs" type="number" inputMode="decimal" step="0.25" min="0.25" max="999" required defaultValue={r?.approvedCuringHrs.toString()} />
        </Field>
        <Field id={`w-${k}`} label={t("Wait before test (hours)")}>
          <Input id={`w-${k}`} name="waitBeforeTestHrs" type="number" inputMode="decimal" step="0.25" min="0" max="999" required defaultValue={r?.waitBeforeTestHrs.toString()} />
        </Field>
        <Field id={`k-${k}`} label={t("Remarks")}><Input id={`k-${k}`} name="remarks" defaultValue={r?.remarks ?? ""} /></Field>
      </Grid>
    );
  };
  return (
    <>
      <Banner tone="blue">
        {bold(t("The rules only use recipes that are both *Approved* and *in use*. A new or changed recipe is a Draft until the production head approves it."))}
      </Banner>
      {!edit && <NoEdit who="the production head, planning or an Admin" />}
      {edit && <Add label={t("Add a draft recipe")}><ActionForm reset action={saveRecipe} submit={t("Add draft recipe")}>{fields()}</ActionForm></Add>}
      {!recipes.length ? <EmptyState>{t("No recipes yet. Until one is approved, curing entries show \"No recipe\".")}</EmptyState> : (
        <List>
          {recipes.map((r) => (
            <Item
              key={r.id}
              editable={edit || approve}
              summary={
                <>
                  <StatusChip status={r.status} /> <Chip tone={r.inUse ? "green" : "grey"}>{t(r.inUse ? "In use" : "Not in use")}</Chip>
                  <strong>{r.compound}</strong><span>{r.product.name}</span>
                  <span className="text-slate-600">{r.curingType} · {t("cure {d}", { d: fmtDuration(r.approvedCuringHrs) })} · {t("wait {d}", { d: fmtDuration(r.waitBeforeTestHrs) })}</span>
                </>
              }
            >
              {r.approvedAt && <p className="mb-3 text-xs text-slate-600">{t("Approved {at} by {who}", { at: fmtDateTime(r.approvedAt), who: r.approvedBy ?? "–" })}</p>}
              {edit && (
                <ActionForm action={saveRecipe} submit={t("Save recipe")} confirm={r.status === "APPROVED" ? t("If you change the compound, product, curing type or hours, this recipe goes back to Draft and the rules stop using it until the production head approves it again. Save?") : undefined}>
                  {fields(r)}
                  {r.status === "APPROVED" && <p className="mt-2 text-sm text-amber-900">{t("Changing the compound, product, curing type or hours puts this recipe back to Draft. It then needs approval again.")}</p>}
                </ActionForm>
              )}
              <div className="mt-3 flex flex-wrap gap-3 border-t border-slate-200 pt-3">
                {r.status === "DRAFT" && (approve ? (
                  <ActionForm action={approveRecipe} submit={t("Approve recipe")} className="[&>div]:mt-0" confirm={t("Approve this recipe? The rules will use its hours from now on.")}><Id id={r.id} /></ActionForm>
                ) : <p className="text-sm text-slate-600">{t("Waiting for the production head to approve.")}</p>)}
                {edit && (
                  <ActionForm action={setRecipeState} submit={t(r.inUse ? "Take out of use" : "Put in use")} variant="secondary" className="[&>div]:mt-0">
                    <Id id={r.id} /><input type="hidden" name="what" value={r.inUse ? "unuse" : "use"} />
                  </ActionForm>
                )}
                {edit && r.status !== "RETIRED" && (
                  <ActionForm action={setRecipeState} submit={t("Retire recipe")} variant="secondary" className="[&>div]:mt-0" confirm={t("Retire this recipe? The rules will stop using it.")}>
                    <Id id={r.id} /><input type="hidden" name="what" value="retire" />
                  </ActionForm>
                )}
              </div>
            </Item>
          ))}
        </List>
      )}
    </>
  );
}

async function Users({ user }: { user: SessionUser }) {
  const [users, t] = await Promise.all([prisma.user.findMany({ orderBy: [{ active: "desc" }, { email: "asc" }] }), getT()]);
  const edit = can(user, "settings");
  const fields = (u?: (typeof users)[number]) => {
    const k = u?.id ?? "new";
    return (
      <>
        <Grid>
          {u ? <Id id={u.id} /> : <Field id="u-email" label={t("Company email")}><Input id="u-email" name="email" type="email" required /></Field>}
          <Field id={`un-${k}`} label={t("Name")}><Input id={`un-${k}`} name="name" defaultValue={u?.name ?? ""} /></Field>
          {u && <Check name="active" label={t("Active (can sign in)")} defaultChecked={u.active} />}
        </Grid>
        <fieldset className="mt-2">
          <legend className="text-sm font-medium text-slate-800">{t("Roles")}</legend>
          <div className="grid grid-cols-2 lg:grid-cols-3">
            {Object.values(Role).map((r) => <Check key={r} name="roles" value={r} label={t(ROLE_LABEL[r])} defaultChecked={parseRoles(u?.role).includes(r)} />)}
          </div>
        </fieldset>
      </>
    );
  };
  return (
    <>
      <p className="mb-3 text-sm text-slate-600">{t("Anyone with a company Google account can sign in and read. Add them here to give them a role.")}</p>
      {!edit && <NoEdit who="an Admin" />}
      {edit && <Add label={t("Add a user")}><ActionForm reset action={saveUser} submit={t("Add user")}>{fields()}</ActionForm></Add>}
      {!users.length ? <EmptyState>{t("No users yet.")}</EmptyState> : (
        <List>
          {users.map((u) => (
            <Item
              key={u.id}
              editable={edit}
              summary={<><strong className="break-all">{u.email}</strong>{u.name && <span className="text-slate-600">{u.name}</span>}{parseRoles(u.role).map((r) => <Chip key={r} tone="blue">{t(ROLE_LABEL[r])}</Chip>)}{!parseRoles(u.role).length && <Chip>{t("Viewer")}</Chip>}{!u.active && <Chip tone="red">{t("Inactive")}</Chip>}</>}
            >
              <ActionForm action={saveUser} submit={t("Save user")}>{fields(u)}</ActionForm>
            </Item>
          ))}
        </List>
      )}
    </>
  );
}

async function Units({ user }: { user: SessionUser }) {
  const [units, boilers, t] = await Promise.all([prisma.curingUnit.findMany({ orderBy: { code: "asc" } }), prisma.boiler.findMany({ orderBy: { code: "asc" } }), getT()]);
  const edit = can(user, "masters");
  const rows = [...units.map((u) => ({ ...u, kind: u.type as string })), ...boilers.map((b) => ({ ...b, kind: "BOILER" }))];
  const KIND: Record<string, string> = { TANK: "Tank", AUTOCLAVE: "Autoclave", BOILER: "Boiler" };
  return (
    <>
      {!edit && <NoEdit who="the production head, planning or an Admin" />}
      {edit && (
        <Add label={t("Add a tank, autoclave or boiler")}>
          <ActionForm reset action={saveUnit} submit={t("Add")}>
            <Grid>
              <Field id="unit-kind" label={t("What is it")}>
                <Select id="unit-kind" name="kind" required>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}</Select>
              </Field>
              <Field id="unit-code" label={t("Code")} hint={t("Short and fixed, e.g. ACL01 or UBL07.")}><Input id="unit-code" name="code" required /></Field>
              <Field id="unit-name" label={t("Name")}><Input id="unit-name" name="name" required /></Field>
            </Grid>
          </ActionForm>
        </Add>
      )}
      {!rows.length ? <EmptyState>{t("No tanks, autoclaves or boilers yet.")}</EmptyState> : (
        <List>
          {rows.map((u) => (
            <Item key={u.id} editable={edit} summary={<><Chip tone="blue">{t(KIND[u.kind])}</Chip><strong>{u.name}</strong><span className="text-slate-600">{u.code}</span>{!u.active && <Chip>{t("Inactive")}</Chip>}</>}>
              <ActionForm action={saveUnit} submit={t("Save")}>
                <Id id={u.id} /><input type="hidden" name="kind" value={u.kind} />
                <Grid>
                  <Field id={`un-${u.id}`} label={t("Name")}><Input id={`un-${u.id}`} name="name" required defaultValue={u.name} /></Field>
                  <Check name="active" label={t("Active")} defaultChecked={u.active} />
                </Grid>
              </ActionForm>
            </Item>
          ))}
        </List>
      )}
    </>
  );
}
