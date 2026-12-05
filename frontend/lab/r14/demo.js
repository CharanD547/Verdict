/* Local review path: the loopback lab server exchanges its synthetic closer
 * account for a normal workspace cookie. No passphrase or invitation is shown. */
const demoButtons = document.querySelectorAll("[data-demo-enter]");
const demoStatus = document.querySelector("[data-demo-status]");

async function enterDemo(button) {
  const original = button.innerHTML;
  button.disabled = true;
  button.textContent = "Entering demo…";
  try {
    const response = await fetch("/__demo-login", {
      method: "POST",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || "The local demo account is unavailable.");
    location.href = "app.html#/overview";
  } catch (error) {
    button.disabled = false;
    button.innerHTML = original;
    if (demoStatus) demoStatus.textContent = `Demo unavailable: ${error.message}`;
  }
}

demoButtons.forEach((button) => button.addEventListener("click", () => enterDemo(button)));
