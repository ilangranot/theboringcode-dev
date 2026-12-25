// Says what reached the MCP Worker, and what the website's AccountService makes of the token it was sent.
export default {
  async fetch(request, testWorkerEnvironment) {
    const tokenString = request.headers.get("authorization")?.replace("Bearer ", "");
    const tokenDict = tokenString ? await testWorkerEnvironment.ACCOUNT.validateToken(request.url, tokenString) : null;
    const accountDict = tokenDict ? await testWorkerEnvironment.ACCOUNT.getAccountDict(tokenDict.props.userIdInteger) : null;
    return Response.json({ urlString: request.url, methodString: request.method, bodyString: await request.text(), usernameString: accountDict?.usernameString ?? null });
  },
};
