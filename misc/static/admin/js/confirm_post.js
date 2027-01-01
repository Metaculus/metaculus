// Usage: <button type="button" data-post-url="..." data-confirm="...">
document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-post-url]");
  if (!button || !window.confirm(button.dataset.confirm)) return;

  const form = document.createElement("form");
  form.method = "post";
  form.action = button.dataset.postUrl;
  form.append(
    document.querySelector("[name=csrfmiddlewaretoken]").cloneNode()
  );
  document.body.append(form);
  form.submit();
});
