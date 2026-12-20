function styleSelectMenus(owner) {
  function openMenu(select) {
    if (select.disabled || select.multiple || select.size > 1) return false;
    const menu = document.createElement('dialog');
    menu.className = 'choice-menu';
    menu.innerHTML = '<header><h2 id="choice-title"></h2><button type="button" aria-label="닫기"><span aria-hidden="true"></span></button></header><div class="choice-options"></div>';
    const label = select.labels?.[0]?.cloneNode(true);
    label?.querySelectorAll('select').forEach(node => node.remove());
    menu.querySelector('h2').textContent = select.getAttribute('aria-label') || label?.textContent.trim() || '옵션 선택';
    menu.setAttribute('aria-labelledby', 'choice-title');
    menu.querySelector('header button').onclick = () => menu.close();
    const options = menu.querySelector('.choice-options');
    let selected;
    for (const option of select.options) {
      if (option.hidden) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = option.label;
      button.disabled = option.disabled || option.closest('optgroup')?.disabled === true;
      button.setAttribute('aria-pressed', String(option.selected));
      if (option.selected) selected = button;
      button.onclick = () => {
        menu.close();
        if (option.selected || !select.isConnected) return;
        select.selectedIndex = option.index;
        for (const type of ['input', 'change']) {
          select.dispatchEvent(new owner.defaultView.Event(type, { bubbles: true }));
        }
      };
      options.append(button);
    }
    menu.addEventListener('close', () => {
      menu.remove();
      if (select.isConnected) select.focus({ preventScroll: true });
    }, { once: true });
    menu.addEventListener('click', event => {
      if (event.target === menu) menu.close();
    });
    document.body.append(menu);
    menu.showModal();
    if (selected && !selected.disabled) {
      selected.focus({ preventScroll: true });
      options.scrollTop = Math.max(0, selected.getBoundingClientRect().top - options.getBoundingClientRect().top - options.clientHeight / 3);
    }
    return true;
  }

  owner.addEventListener('mousedown', event => {
    const select = event.target.closest?.('select');
    if (event.button === 0 && select && !select.disabled && !select.multiple && select.size <= 1) event.preventDefault();
  });
  owner.addEventListener('click', event => {
    const select = event.target.closest?.('select');
    if (select && openMenu(select)) event.preventDefault();
  });
  owner.addEventListener('keydown', event => {
    if (event.target.tagName === 'SELECT' && ['Enter', ' ', 'F4'].includes(event.key) && openMenu(event.target)) {
      event.preventDefault();
    }
  });
}

styleSelectMenus(document);
