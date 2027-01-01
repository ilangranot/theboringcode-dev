// Which Docker images a repo's sessions may name: a plain name with an optional tag, so nothing else gets onto docker's command line.
const IMAGE_REGEX = /^[a-z0-9][a-z0-9./_-]*(?::[\w.-]+)?$/;

/**
 * Tells whether a text is an image's name.
 *
 * @param {string} imageString e.g. "node:24"
 * @returns {boolean} whether docker may get it
 */
export function isImageName(imageString) {
  return IMAGE_REGEX.test(imageString);
}
