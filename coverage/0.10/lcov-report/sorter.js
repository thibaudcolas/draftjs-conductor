/* eslint-disable */
"use strict";

// Enables sorting and filtering of the summary table in `root`, the returned
// function disables them
function addSorting(root = document) {
  const controller = new AbortController();
  const currentSort = {
    index: 0,
    desc: false,
  };
  let cols;

  // returns the summary table element
  function getTable() {
    return root.querySelector(".coverage-summary");
  }
  // returns the thead element of the summary table
  function getTableHeader() {
    return getTable().querySelector("thead tr");
  }
  // returns the tbody element of the summary table
  function getTableBody() {
    return getTable().querySelector("tbody");
  }
  // returns the th element for nth column
  function getNthColumn(n) {
    return getTableHeader().querySelectorAll("th")[n];
  }

  function onFilterInput() {
    const searchValue = root.querySelector("#fileSearch").value;
    const rows = getTableBody().children;

    // Try to create a RegExp from the searchValue. If it fails (invalid regex),
    // it will be treated as a plain text search
    let searchRegex;
    try {
      searchRegex = new RegExp(searchValue, "i"); // 'i' for case-insensitive
    } catch (error) {
      searchRegex = null;
    }

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      let isMatch = false;

      if (searchRegex) {
        // If a valid regex was created, use it for matching
        isMatch = searchRegex.test(row.textContent);
      } else {
        // Otherwise, fall back to the original plain text search
        isMatch = row.textContent.toLowerCase().includes(searchValue.toLowerCase());
      }

      row.style.display = isMatch ? "" : "none";
    }
  }

  // loads the search box
  function addSearchBox() {
    const template = root.querySelector("#filterTemplate");
    const templateClone = template.content.cloneNode(true);
    templateClone
      .getElementById("fileSearch")
      .addEventListener("input", onFilterInput, { signal: controller.signal });
    template.parentElement.appendChild(templateClone);
  }

  // loads all columns
  function loadColumns() {
    const colNodes = getTableHeader().querySelectorAll("th");
    const cols = [];

    for (const colNode of colNodes) {
      const col = {
        key: colNode.getAttribute("data-col"),
        sortable: !colNode.getAttribute("data-nosort"),
        type: colNode.getAttribute("data-type") || "string",
      };
      cols.push(col);
      if (col.sortable) {
        col.defaultDescSort = col.type === "number";
        colNode.innerHTML = colNode.innerHTML + '<span class="sorter"></span>';
      }
    }
    return cols;
  }
  // attaches a data attribute to every tr element with an object
  // of data values keyed by column name
  function loadRowData(tableRow) {
    const tableCols = tableRow.querySelectorAll("td");
    const data = {};

    for (let i = 0; i < tableCols.length; i += 1) {
      const col = cols[i];
      let val = tableCols[i].getAttribute("data-value");
      if (col.type === "number") {
        val = Number(val);
      }
      data[col.key] = val;
    }
    return data;
  }
  // loads all row data
  function loadData() {
    for (const row of getTableBody().querySelectorAll("tr")) {
      row.data = loadRowData(row);
    }
  }
  // sorts the table using the data for the ith column
  function sortByIndex(index, desc) {
    const key = cols[index].key;
    const sorter = (a, b) => {
      a = a.data[key];
      b = b.data[key];
      return a < b ? -1 : a > b ? 1 : 0;
    };
    const finalSorter = desc ? (a, b) => -1 * sorter(a, b) : sorter;
    const tableBody = getTableBody();
    const rows = [...tableBody.querySelectorAll("tr")];

    for (const row of rows) {
      tableBody.removeChild(row);
    }

    rows.sort(finalSorter);

    for (const row of rows) {
      tableBody.appendChild(row);
    }
  }
  // removes sort indicators for current column being sorted
  function removeSortIndicators() {
    const col = getNthColumn(currentSort.index);

    col.className = col.className.replace(/ sorted$/, "").replace(/ sorted-desc$/, "");
  }
  // adds sort indicators for current column being sorted
  function addSortIndicators() {
    getNthColumn(currentSort.index).className += currentSort.desc ? " sorted-desc" : " sorted";
  }
  // adds event listeners for all sorter widgets
  function enableUI() {
    cols.forEach((col, i) => {
      if (!col.sortable) {
        return;
      }

      // add the click event handler on the th so users
      // dont have to click on those tiny arrows
      const el = getNthColumn(i).querySelector(".sorter").parentElement;
      el.addEventListener(
        "click",
        () => {
          let desc = col.defaultDescSort;

          if (currentSort.index === i) {
            desc = !currentSort.desc;
          }
          sortByIndex(i, desc);
          removeSortIndicators();
          currentSort.index = i;
          currentSort.desc = desc;
          addSortIndicators();
        },
        { signal: controller.signal },
      );
    });
  }

  if (getTable()) {
    cols = loadColumns();
    loadData();
    addSearchBox();
    addSortIndicators();
    enableUI();
  }

  return () => controller.abort();
}
