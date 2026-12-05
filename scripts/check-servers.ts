// The two sites the accessibility and performance checks serve:
// the real build, and the test fixture, whose content holds a confirmed project page.
export const SITE_PORT = 4400;
export const FIXTURE_PORT = 4401;

export const SITE_URL = `http://127.0.0.1:${SITE_PORT}`;
export const FIXTURE_URL = `http://127.0.0.1:${FIXTURE_PORT}`;

export const SITE_DIST = "dist";
export const FIXTURE_DIST = "tests/fixtures/site/dist";

/** The fixture's one confirmed project. */
export const FIXTURE_PROJECT = "/projects/confirmed-project";
