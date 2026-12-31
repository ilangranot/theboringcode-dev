// Who may claim a session: only our own workflow, on the branch that deploys this site. GitHub signs a short-lived token for each run (OpenID Connect), so there is no secret to keep.
const ISSUER_STRING = "https://token.actions.githubusercontent.com";
const REPOSITORY_STRING = "ilangranot/theboringcode-dev";
const WORKFLOW_PATH_STRING = ".github/workflows/contribute.yml";
const SIGNING_ALGORITHM_DICT = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };

/**
 * Tells whether a token is from a run of our contribute workflow.
 *
 * @param {object} workerEnvironment Worker env with SITE_ORIGIN and ENVIRONMENT_NAME
 * @param {string} tokenString the run's OpenID Connect token
 * @returns {Promise<boolean>} true when GitHub signed it for this site, this repo, this workflow and this site's branch, and it hasn't expired
 */
export async function isContributeWorkflow(workerEnvironment, tokenString) {
  const [headerString, claimString, signatureString] = tokenString.split(".");
  if (!signatureString) return false;
  try {
    const { kid: keyIdString, alg: algorithmString } = getDecodedDict(headerString);
    return algorithmString === "RS256" && isExpectedRun(workerEnvironment, getDecodedDict(claimString)) && await isSignedByGithub(keyIdString, `${headerString}.${claimString}`, getByteArray(signatureString));
  } catch {
    return false;
  }
}

function isExpectedRun(workerEnvironment, claimDict) {
  const refString = workerEnvironment.ENVIRONMENT_NAME === "staging" ? "refs/heads/develop" : "refs/heads/main";
  const nowSecondInteger = Date.now() / 1000;
  return claimDict.iss === ISSUER_STRING && claimDict.aud === workerEnvironment.SITE_ORIGIN && claimDict.exp > nowSecondInteger && claimDict.nbf <= nowSecondInteger + 60
    && claimDict.repository === REPOSITORY_STRING && claimDict.ref === refString && claimDict.job_workflow_ref === `${REPOSITORY_STRING}/${WORKFLOW_PATH_STRING}@${refString}`;
}

async function isSignedByGithub(keyIdString, signedString, signatureByteArray) {
  const { keys: keyDictList } = await (await fetch(`${ISSUER_STRING}/.well-known/jwks`)).json();
  const keyDict = keyDictList.find(({ kid }) => kid === keyIdString);
  if (!keyDict) return false;
  const publicKey = await crypto.subtle.importKey("jwk", { kty: keyDict.kty, n: keyDict.n, e: keyDict.e }, SIGNING_ALGORITHM_DICT, false, ["verify"]);
  return crypto.subtle.verify(SIGNING_ALGORITHM_DICT, publicKey, signatureByteArray, new TextEncoder().encode(signedString));
}

function getDecodedDict(base64UrlString) {
  return JSON.parse(new TextDecoder().decode(getByteArray(base64UrlString)));
}

function getByteArray(base64UrlString) {
  return Uint8Array.from(atob(base64UrlString.replaceAll("-", "+").replaceAll("_", "/")), (characterString) => characterString.charCodeAt(0));
}
