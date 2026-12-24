// Small helpers to build the elements of /decisions. Text always goes in as text, never as HTML.

/**
 * Makes an element.
 *
 * @param {string} tagString the tag, e.g. "div"
 * @param {string} [classString] its class
 * @param {string} [textString] its text
 * @returns {HTMLElement} the element; a button doesn't submit
 */
export function getElement(tagString, classString = "", textString = "") {
  return Object.assign(document.createElement(tagString), { className: classString, textContent: textString, ...(tagString === "button" && { type: "button" }) });
}

/**
 * Makes an element with children.
 *
 * @param {string} tagString the tag
 * @param {string} classString its class
 * @param {Array<Node|string>} childList what goes in it
 * @returns {HTMLElement} the element
 */
export function getParentElement(tagString, classString, childList) {
  const parentElement = getElement(tagString, classString);
  parentElement.append(...childList);
  return parentElement;
}

/**
 * Makes a button.
 *
 * @param {string} classString its class
 * @param {Array<Node|string>} childList what goes in it
 * @param {() => void} onClick what a click does
 * @returns {HTMLButtonElement} the button
 */
export function getButtonElement(classString, childList, onClick) {
  const buttonElement = getParentElement("button", classString, childList);
  buttonElement.addEventListener("click", onClick);
  return buttonElement;
}
