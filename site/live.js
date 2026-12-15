const root = document.querySelector("#app");
bindSite(root);
if (window.pageState.page==="events") {
  const data = JSON.parse(document.querySelector("#events-data").textContent);
  const area = document.createElement("template");
  area.innerHTML = renderSite(data,window.pageState);
  root.querySelector("main").replaceWith(area.content.querySelector("main"));
}
