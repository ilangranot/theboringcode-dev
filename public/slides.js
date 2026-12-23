// The home page getting-started slideshow: shows one frame at a time, stepped by the ← → buttons or the arrow keys, wrapping around.
const slidesElement = document.querySelector("[data-slides]");
const slideElementList = slidesElement.querySelectorAll(".slide");
const countElement = slidesElement.querySelector("[data-count]");
let currentSlideIndexInteger = 0;

slidesElement.addEventListener("click", (event) => {
  const stepButtonElement = event.target.closest("[data-step]");
  if (stepButtonElement) setCurrentSlideByIndex(currentSlideIndexInteger + Number(stepButtonElement.dataset.step));
});
slidesElement.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft") setCurrentSlideByIndex(currentSlideIndexInteger - 1);
  if (event.key === "ArrowRight") setCurrentSlideByIndex(currentSlideIndexInteger + 1);
});

function setCurrentSlideByIndex(slideIndexInteger) {
  currentSlideIndexInteger = (slideIndexInteger + slideElementList.length) % slideElementList.length;
  slideElementList.forEach((slideElement, indexInteger) => { slideElement.hidden = indexInteger !== currentSlideIndexInteger; });
  countElement.textContent = `${currentSlideIndexInteger + 1} / ${slideElementList.length}`;
}
