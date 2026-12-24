// Says what reached the MCP Worker, and what the website's AccountService makes of the token it was sent.
export default {
  async fetch(request, env) {
    const tokenString = request.headers.get("authorization")?.replace("Bearer ", "");
    const tokenDict = tokenString ? await env.ACCOUNT.validateToken(request.url, tokenString) : null;
    const accountDict = tokenDict ? await env.ACCOUNT.getAccountDict(tokenDict.props.userIdInteger) : null;
    return Response.json({ urlString: request.url, methodString: request.method, bodyString: await request.text(), usernameString: accountDict?.usernameString ?? null });
  },
};
