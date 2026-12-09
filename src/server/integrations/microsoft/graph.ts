import { AppError } from "../../errors";

/**
 * Cliente mínimo do Microsoft Graph v1.0 (somente endpoints oficiais documentados).
 * https://learn.microsoft.com/graph/api/overview
 */
const BASE = "https://graph.microsoft.com/v1.0";
const TZ = "America/Sao_Paulo";

export async function graphFetch<T = any>(token: string, path: string, init: RequestInit & { fetchImpl?: typeof fetch } = {}): Promise<T> {
  const { fetchImpl = fetch, ...rest } = init;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetchImpl(path.startsWith("http") ? path : `${BASE}${path}`, {
      ...rest, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", Prefer: `outlook.timezone="${TZ}"`, ...(rest.headers ?? {}) },
    });
    if ((res.status === 429 || res.status === 503) && attempt < 2) {
      const wait = Math.min(Number(res.headers.get("retry-after") ?? 2), 10) * 1000;
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    if (res.status === 202 || res.status === 204) return {} as T;
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new AppError(`Microsoft Graph ${res.status}: ${(json as any)?.error?.message ?? res.statusText}`, "graph_error", res.status >= 500 ? 502 : 400);
    return json as T;
  }
  throw new AppError("Microsoft Graph indisponível no momento", "graph_error", 502);
}

const recipients = (list: string[]) => list.map((address) => ({ emailAddress: { address } }));

export const graph = {
  me: (t: string) => graphFetch(t, "/me?$select=id,displayName,mail,userPrincipalName"),

  listMessages: async (t: string, o: { search?: string; top?: number }) => {
    const top = Math.min(o.top ?? 10, 25);
    const select = "$select=id,subject,from,toRecipients,receivedDateTime,bodyPreview,webLink,hasAttachments";
    // $search não pode ser combinado com $orderby (limitação documentada do Graph).
    const path = o.search ? `/me/messages?$search=${encodeURIComponent(`"${o.search.replace(/"/g, "")}"`)}&$top=${top}&${select}` : `/me/messages?$top=${top}&$orderby=receivedDateTime desc&${select}`;
    const r = await graphFetch<{ value: any[] }>(t, path);
    return r.value.map((m) => ({ id: m.id, assunto: m.subject, de: m.from?.emailAddress?.address, recebido: m.receivedDateTime, previa: m.bodyPreview, anexos: m.hasAttachments, link: m.webLink }));
  },

  createDraft: (t: string, m: { to: string[]; subject: string; html: string }) =>
    graphFetch<{ id: string; webLink: string }>(t, "/me/messages", { method: "POST", body: JSON.stringify({ subject: m.subject, body: { contentType: "HTML", content: m.html }, toRecipients: recipients(m.to) }) }),

  sendMail: (t: string, m: { to: string[]; subject: string; html: string }) =>
    graphFetch(t, "/me/sendMail", { method: "POST", body: JSON.stringify({ message: { subject: m.subject, body: { contentType: "HTML", content: m.html }, toRecipients: recipients(m.to) }, saveToSentItems: true }) }),

  calendarView: async (t: string, startISO: string, endISO: string) => {
    const r = await graphFetch<{ value: any[] }>(t, `/me/calendarView?startDateTime=${encodeURIComponent(startISO)}&endDateTime=${encodeURIComponent(endISO)}&$orderby=start/dateTime&$top=50&$select=subject,start,end,location,attendees,organizer,isOnlineMeeting,webLink`);
    return r.value.map((e) => ({ assunto: e.subject, inicio: e.start?.dateTime, fim: e.end?.dateTime, local: e.location?.displayName, organizador: e.organizer?.emailAddress?.name, participantes: (e.attendees ?? []).map((a: any) => a.emailAddress?.address), online: e.isOnlineMeeting, link: e.webLink }));
  },

  createEvent: (t: string, e: { subject: string; startLocal: string; endLocal: string; location?: string; attendees?: string[]; body?: string; online?: boolean }) =>
    graphFetch<{ id: string; webLink: string }>(t, "/me/events", { method: "POST", body: JSON.stringify({
      subject: e.subject, start: { dateTime: e.startLocal, timeZone: TZ }, end: { dateTime: e.endLocal, timeZone: TZ },
      ...(e.location ? { location: { displayName: e.location } } : {}), ...(e.body ? { body: { contentType: "HTML", content: e.body } } : {}),
      ...(e.attendees?.length ? { attendees: e.attendees.map((a) => ({ emailAddress: { address: a }, type: "required" })) } : {}),
      ...(e.online ? { isOnlineMeeting: true, onlineMeetingProvider: "teamsForBusiness" } : {}),
    }) }),

  /** Pesquisa em OneDrive e SharePoint pela Microsoft Search API. */
  searchFiles: async (t: string, query: string) => {
    const r = await graphFetch<{ value: any[] }>(t, "/search/query", { method: "POST", body: JSON.stringify({ requests: [{ entityTypes: ["driveItem"], query: { queryString: query }, from: 0, size: 15 }] }) });
    const hits = r.value?.[0]?.hitsContainers?.[0]?.hits ?? [];
    return hits.map((h: any) => ({ nome: h.resource?.name, trecho: h.summary, modificado: h.resource?.lastModifiedDateTime, por: h.resource?.lastModifiedBy?.user?.displayName, link: h.resource?.webUrl }));
  },
};
