// The tabs of /decisions. The open one is in the address (e.g. /decisions#history), so a reload or a link keeps it.

/**
 * Makes the tabs work and opens the one in the address, or the first.
 *
 * @param {HTMLElement} tabListElement holds a button per tab; its data-tab names the panel, whose id is e.g. "history-panel"
 * @param {(tabString: string) => void} onOpen what opening a tab does
 * @returns {void}
 */
export function startTabs(tabListElement, onOpen) {
  const tabButtonList = [...tabListElement.querySelectorAll("[data-tab]")].filter((tabButton) => !tabButton.hidden);
  tabButtonList.forEach((tabButton) => tabButton.addEventListener("click", () => {
    history.replaceState(null, "", `#${tabButton.dataset.tab}`);
    openTab(tabButton);
  }));
  openTab(tabButtonList.find((tabButton) => `#${tabButton.dataset.tab}` === location.hash) ?? tabButtonList[0]);

  function openTab(openTabButton) {
    tabButtonList.forEach((tabButton) => {
      const isOpen = tabButton === openTabButton;
      tabButton.classList.toggle("active", isOpen);
      tabButton.setAttribute("aria-selected", isOpen);
      document.getElementById(`${tabButton.dataset.tab}-panel`).hidden = !isOpen;
    });
    onOpen(openTabButton.dataset.tab);
  }
}
