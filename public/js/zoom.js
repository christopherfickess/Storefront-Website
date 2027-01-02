// A product's photo over the whole window. A press makes it twice as big, and then it follows the mouse or a finger.
export function openZoom(photo) {
  const dialog = Object.assign(document.createElement("dialog"), { className: "zoom" });
  dialog.setAttribute("aria-label", "Photo");
  dialog.innerHTML = '<button type="button" class="button compact ghost">Close</button><div><button type="button" class="zoom-photo" aria-label="Zoom" aria-pressed="false"></button></div>';
  const [close, frame] = dialog.children;
  const [button] = frame.children;
  const image = Object.assign(new Image(900, 900), { src: photo.src.replace("-400.webp", "-900.webp"), alt: photo.alt });
  button.append(image);

  // Keeps the spot under the pointer in view. x and y are parts of the frame, from 0 to 1.
  const lookAt = (x, y) => frame.scrollTo((frame.scrollWidth - frame.clientWidth) * x, (frame.scrollHeight - frame.clientHeight) * y);
  const spot = ({ clientX, clientY }) => {
    const { left, top, width, height } = frame.getBoundingClientRect();
    return [(clientX - left) / width, (clientY - top) / height];
  };
  button.addEventListener("click", (event) => {
    const where = event.detail ? spot(event) : [0.5, 0.5]; // the keyboard has no spot
    const big = frame.classList.toggle("is-big");
    button.setAttribute("aria-pressed", big);
    if (big) lookAt(...where);
  });
  frame.addEventListener("pointermove", (event) => event.pointerType === "mouse" && lookAt(...spot(event)));
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => event.target === dialog && dialog.close());
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
