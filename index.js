(() => {
  "use strict";
  const search = document.querySelector("#search");
  const entries = [...document.querySelectorAll(".papers li")];
  const count = document.querySelector("#count");
  const empty = document.querySelector("#empty");
  function filter() {
    const words = search.value.normalize("NFKC").toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    let matches = 0;
    for (const entry of entries) {
      const searchable = (entry.textContent + " " + entry.dataset.paper).normalize("NFKC").toLocaleLowerCase();
      entry.hidden = !words.every(word => searchable.includes(word));
      if (!entry.hidden) matches++;
    }
    count.textContent = matches + " 篇论文";
    empty.hidden = matches !== 0;
  }
  search.addEventListener("input", filter);
  filter();
})();
