import { config } from "zod/v4/core";

// SEC-9: Zod tests once per page whether eval works. Our CSP forbids eval, so that harmless test
// would send a violation report on every page view. jitless skips it; form-sized parsing doesn't need it.
config({ jitless: true });
