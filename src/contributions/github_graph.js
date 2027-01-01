// What the panel reads from GitHub, through the owner's own GitHub connection (/account): well-known projects, their rules for contributors, and the issues nobody works on. Public projects only, and nothing is ever written.
import { getUserAccessTokenString } from "../account/github_app.js";
import { isFullName } from "./full_name.js";
import { WORK_FIELD_STRING, getTakenReasonString } from "./issue_availability.js";

const GRAPHQL_URL_STRING = "https://api.github.com/graphql";
const FILE_PATH_LIST = ["CONTRIBUTING.md", ".github/CONTRIBUTING.md", "CONTRIBUTING.adoc", "AI_POLICY.md", "CODING_ASSISTANTS.md", "AGENTS.md", ".github/PULL_REQUEST_TEMPLATE.md"];
const MAX_REPOSITORY_PAGE_INTEGER = 3;
const ACTIVE_DAY_INTEGER = 30;
const SEARCH_QUERY_STRING = "query($searchString: String!, $cursorString: String) { search(type: REPOSITORY, query: $searchString, first: 100, after: $cursorString) { pageInfo { hasNextPage endCursor } nodes { ... on Repository { nameWithOwner } } } }";
const PROJECT_QUERY_STRING = `query($ownerString: String!, $nameString: String!) { repository(owner: $ownerString, name: $nameString) { nameWithOwner stargazerCount description defaultBranchRef { name } rootTree: object(expression: "HEAD:") { ... on Tree { entries { name } } }
  ${FILE_PATH_LIST.map((pathString, indexInteger) => `file${indexInteger}: object(expression: "HEAD:${pathString}") { ... on Blob { text } }`).join(" ")}
  issues(states: OPEN, first: 40, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { number title bodyText createdAt labels(first: 8) { nodes { name } } comments(last: 4) { nodes { author { login } bodyText } } ${WORK_FIELD_STRING} } } } }`;
const ISSUE_QUERY_STRING = `query($ownerString: String!, $nameString: String!, $issueInteger: Int!, $branchString: String!) { repository(owner: $ownerString, name: $nameString) { isPrivate ref(qualifiedName: $branchString) { target { oid } } defaultBranchRef { target { oid } } issue(number: $issueInteger) { ${WORK_FIELD_STRING} } } }`;

/**
 * Lists active public projects in a language, the most starred first.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET and OWNER_USER_ID
 * @param {string} languageString the main language, e.g. "Java"
 * @param {number} minStarInteger the fewest stars
 * @returns {Promise<string[]>} up to 300 full names, "owner/name"
 * @throws {Error} if GitHub isn't connected or refuses
 */
export async function getKnownProjectNameList(workerEnvironment, languageString, minStarInteger) {
  const activeSinceString = new Date(Date.now() - ACTIVE_DAY_INTEGER * 86400000).toISOString().slice(0, 10);
  const searchString = `is:public archived:false language:${languageString} stars:>=${minStarInteger} pushed:>${activeSinceString} sort:stars`;
  const fullNameList = [];
  let pageInfo = { hasNextPage: true, endCursor: null };
  for (let pageInteger = 0; pageInteger < MAX_REPOSITORY_PAGE_INTEGER && pageInfo.hasNextPage; pageInteger += 1) {
    const { search: searchDict } = await getGraphDict(workerEnvironment, SEARCH_QUERY_STRING, { searchString, cursorString: pageInfo.endCursor });
    fullNameList.push(...searchDict.nodes.map(({ nameWithOwner }) => nameWithOwner));
    pageInfo = searchDict.pageInfo;
  }
  return fullNameList;
}

/**
 * Keeps the names that are active public projects.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET and OWNER_USER_ID
 * @param {string[]} fullNameList up to 100 names, "owner/name"
 * @returns {Promise<string[]>} those that exist, as GitHub writes them, in the same order; a project that was renamed is left out
 * @throws {Error} if GitHub isn't connected or refuses
 */
export async function getExistingProjectNameList(workerEnvironment, fullNameList) {
  const validNameList = fullNameList.filter(isFullName);
  if (!validNameList.length) return [];
  const searchString = `${validNameList.map((fullNameString) => `repo:${fullNameString}`).join(" ")} is:public archived:false`;
  const { search: searchDict } = await getGraphDict(workerEnvironment, SEARCH_QUERY_STRING, { searchString, cursorString: null });
  const existingNameByLowerCaseMap = new Map(searchDict.nodes.map(({ nameWithOwner }) => [nameWithOwner.toLowerCase(), nameWithOwner]));
  return [...new Set(validNameList.map((fullNameString) => existingNameByLowerCaseMap.get(fullNameString.toLowerCase())).filter(Boolean))];
}

/**
 * Reads one project: its rules for contributors, and its newest open issues that nobody works on.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET and OWNER_USER_ID
 * @param {string} fullNameString "owner/name"
 * @returns {Promise<{fullNameString: string, starInteger: number, descriptionString: string, defaultBranchString: string, rootNameStringList: string[], fileDictList: {pathString: string, contentString: string}[], issueDictList: object[]}>} the project; the issues as GitHub gives them
 * @throws {Error} if GitHub isn't connected or refuses
 */
export async function getProjectDict(workerEnvironment, fullNameString) {
  const { repository: repositoryDict } = await getGraphDict(workerEnvironment, PROJECT_QUERY_STRING, getNameVariableDict(fullNameString));
  return { fullNameString: repositoryDict.nameWithOwner, starInteger: repositoryDict.stargazerCount, descriptionString: repositoryDict.description ?? "", defaultBranchString: repositoryDict.defaultBranchRef.name,
    rootNameStringList: repositoryDict.rootTree.entries.map(({ name }) => name), issueDictList: repositoryDict.issues.nodes.filter((issueDict) => !getTakenReasonString(issueDict)),
    fileDictList: FILE_PATH_LIST.map((pathString, indexInteger) => ({ pathString, contentString: repositoryDict[`file${indexInteger}`]?.text ?? "" })).filter(({ contentString }) => contentString) };
}

/**
 * Looks at one issue as it is now.
 *
 * @param {object} workerEnvironment Worker env with DB, KEY_ENCRYPTION_SECRET and OWNER_USER_ID
 * @param {string} fullNameString "owner/name"
 * @param {number} issueInteger the issue's number
 * @param {string|null} baseBranchString the branch the project takes changes on; null for its default branch
 * @returns {Promise<{takenReasonString: string, baseShaString: string}>} why it isn't free ("" when it is), and the branch's newest commit
 * @throws {Error} if GitHub isn't connected or refuses, or has no such public issue or branch
 */
export async function getIssueStateDict(workerEnvironment, fullNameString, issueInteger, baseBranchString) {
  const { repository: repositoryDict } = await getGraphDict(workerEnvironment, ISSUE_QUERY_STRING, { ...getNameVariableDict(fullNameString), issueInteger, branchString: `refs/heads/${baseBranchString ?? ""}` });
  const baseShaString = (baseBranchString ? repositoryDict.ref : repositoryDict.defaultBranchRef)?.target.oid;
  if (repositoryDict.isPrivate || !repositoryDict.issue || !baseShaString) throw new Error(`GitHub has no public issue #${issueInteger} in ${fullNameString}, or no branch ${baseBranchString}.`);
  return { takenReasonString: getTakenReasonString(repositoryDict.issue), baseShaString };
}

async function getGraphDict(workerEnvironment, queryString, variableDict) {
  const tokenString = await getUserAccessTokenString(workerEnvironment, Number(workerEnvironment.OWNER_USER_ID));
  if (!tokenString) throw new Error("Connect GitHub on /account first: the panel reads projects and issues through it.");
  const graphResponse = await fetch(GRAPHQL_URL_STRING, { method: "POST", headers: { Authorization: `Bearer ${tokenString}`, "User-Agent": "theboringcode.dev" }, body: JSON.stringify({ query: queryString, variables: variableDict }) });
  if (!graphResponse.ok) throw new Error(`GitHub answered ${graphResponse.status}.`);
  const { data: graphDict, errors: errorList } = await graphResponse.json();
  if (!graphDict || Object.values(graphDict).includes(null)) throw new Error(`GitHub: ${errorList?.[0]?.message ?? "no answer"}`);
  return graphDict;
}

function getNameVariableDict(fullNameString) {
  const [ownerString, nameString] = fullNameString.split("/");
  return { ownerString, nameString };
}
