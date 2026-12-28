import { randomBytes } from "node:crypto";
import { CATEGORIES, DETAIL_PLACE, MAP, PLACES, ROUTE, TEAM, USERS, routeStart } from "./data.mjs";

/** Fills an empty instance over its public API. Returns the admin's session
 * cookie and the ids the capture step needs. */
export async function seed(baseUrl) {
  const password = randomBytes(18).toString("base64url");
  const cookies = {};

  async function call(user, method, path, body) {
    const res = await fetch(`${baseUrl}/api${path}`, {
      method,
      headers: { "content-type": "application/json", ...(user && { cookie: cookies[user] }) },
      body: body && JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return { data: await res.json(), cookie: res.headers.getSetCookie()[0]?.split(";")[0] };
  }

  const admin = USERS.admin;
  // Setup only works on an instance without users, so this cannot write into
  // one that is in use.
  const setup = await call(null, "POST", "/auth/setup", { username: admin, password });
  cookies[admin] = setup.cookie;
  await call(admin, "PATCH", "/settings", MAP);

  // Creating a team does not add its creator.
  const memberIds = [setup.data.id];
  for (const username of USERS.members) {
    memberIds.push((await call(admin, "POST", "/users", { username, password })).data.id);
    cookies[username] = (await call(null, "POST", "/auth/login", { username, password })).cookie;
  }
  const team = (await call(admin, "POST", "/teams", { name: TEAM, member_ids: memberIds })).data;

  const categoryIds = {};
  for (const category of CATEGORIES) {
    categoryIds[category.name] = (await call(admin, "POST", "/categories", category)).data.id;
  }

  const placeIds = {};
  for (const { category, ratings, comments = [], ...place } of PLACES) {
    const { id } = (await call(admin, "POST", "/pois", { ...place, category_id: categoryIds[category] })).data;
    placeIds[place.name] = id;
    for (const [user, rating] of Object.entries(ratings)) {
      await call(user, "PUT", `/pois/${id}/visit`, { rating, team_id: team.id });
    }
    for (const [user, text] of comments) await call(user, "POST", `/pois/${id}/comments`, { text });
  }

  const route = (await call(admin, "POST", "/routes", {
    name: ROUTE.name, start_date: routeStart(), team_id: team.id,
  })).data;
  for (const { poi, ...node } of ROUTE.nodes) {
    if (poi && !placeIds[poi]) throw new Error(`Route uses unknown place "${poi}"`);
    await call(admin, "POST", `/routes/${route.id}/nodes`, { ...node, ...(poi && { poi_id: placeIds[poi] }) });
  }

  return { cookie: cookies[admin], routeId: route.id, detailId: placeIds[DETAIL_PLACE] };
}
