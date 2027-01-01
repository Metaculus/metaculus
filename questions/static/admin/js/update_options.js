(function() {
  const ACTION_RENAME = "rename_options";
  const ACTION_DELETE = "delete_options";
  const ACTION_ADD = "add_options";
  const ACTION_CHANGE_GRACE = "change_grace_period_end";
  const ACTION_REORDER = "reorder_options";
  const actionSelect = document.querySelector('.form-row-action select');
  const actionRow = document.querySelector('.form-row-action');
  const rows = {
    old_option: document.querySelector('.form-row-old_option'),
    new_option: document.querySelector('.form-row-new_option'),
    options_to_delete: document.querySelector('.form-row-options_to_delete'),
    new_options: document.querySelector('.form-row-new_options'),
    grace_period_end: document.querySelector('.form-row-grace_period_end'),
    delete_comment: document.querySelector('.form-row-delete_comment'),
    add_comment: document.querySelector('.form-row-add_comment'),
  };
  const reorderRows = Array.from(
    document.querySelectorAll('[data-field-name^="reorder_position_"]')
  );
  const deleteDisclaimer = document.querySelector('.delete-disclaimer');
  const addDisclaimer = document.querySelector('.add-disclaimer');
  const submitButton = document.querySelector('#mc-options-submit');
  const visibilityByAction = {
    [ACTION_RENAME]: ["old_option", "new_option"],
    [ACTION_DELETE]: ["options_to_delete", "delete_comment"],
    [ACTION_ADD]: ["new_options", "grace_period_end", "add_comment"],
    [ACTION_CHANGE_GRACE]: ["grace_period_end"],
    [ACTION_REORDER]: [],
  };

  function disableCatchAllOption() {
    const container = rows.options_to_delete;
    if (!container) return;
    const checkboxes = container.querySelectorAll('input[type="checkbox"]');
    if (!checkboxes.length) return;

    const datasetValue = Array.from(checkboxes).find(
      (input) => input.dataset && input.dataset.catchAll
    )?.dataset.catchAll;
    const catchAllValue =
      datasetValue || checkboxes[checkboxes.length - 1].value;

    checkboxes.forEach((input, idx) => {
      const isCatchAll = catchAllValue && input.value === catchAllValue;
      const isFallbackLast = !catchAllValue && idx === checkboxes.length - 1;
      if (isCatchAll || isFallbackLast) {
        input.disabled = true;
        input.closest('label')?.classList.add('disabled-catch-all');
      }
    });
  }

  function updateVisibility() {
    const action = actionSelect ? actionSelect.value : "";
    if (actionRow) actionRow.style.display = "";
    Object.entries(rows).forEach(([key, row]) => {
      if (!row) return;
      const shouldShow = visibilityByAction[action]?.includes(key) || false;
      row.style.display = shouldShow ? "" : "none";
    });
    reorderRows.forEach((row) => {
      row.style.display = action === ACTION_REORDER ? "" : "none";
    });
    if (deleteDisclaimer) {
      deleteDisclaimer.style.display = action === ACTION_DELETE ? "" : "none";
    }
    if (addDisclaimer) {
      addDisclaimer.style.display = action === ACTION_ADD ? "" : "none";
    }
    if (submitButton) {
      submitButton.disabled = !action || !visibilityByAction[action];
    }
    disableCatchAllOption();
  }

  if (actionSelect) {
    actionSelect.addEventListener("change", updateVisibility);
    updateVisibility();
  }
})();
