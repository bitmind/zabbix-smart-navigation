/*
 * page_context: title of the configuration pages of a host or a template (items, triggers, graphs, discovery rules, prototypes, web
 * scenarios) with its name: "Items <bullet> Zabbix server". Everything comes from the native navigation under the title.
 *
 * The names are user data: text nodes only.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	up.onChange(() => {
		const title = document.getElementById('page-title-general');
		const navigation = document.querySelector('.header-navigation');

		if (!title || !navigation) {
			return;
		}

		// "All hosts" / name, then "Discovery list" / discovery rule.
		const breadcrumbs = [...navigation.querySelectorAll('.breadcrumbs')].map((list) => [...list.querySelectorAll('li')]);
		const list_link = breadcrumbs.length && breadcrumbs[0].length > 1 ? breadcrumbs[0][0].querySelector('a') : null;

		if (!list_link) {
			return;
		}

		if (!('upTitle' in title.dataset)) {
			title.dataset.upTitle = title.textContent.trim();
		}

		// "Items <bullet> host", "Item prototypes <bullet> host: rule".
		const names = [breadcrumbs[0][1], ...breadcrumbs.slice(1).flatMap((items) => items.slice(1))].map(text);
		const key = [title.dataset.upTitle, ...names].join('\n');

		if (title.dataset.upContext === key) {
			return;
		}

		const context = document.createElement('span');

		context.textContent = names.join(': ');

		title.dataset.upContext = key;
		title.title = `${title.dataset.upTitle} \u2022 ${names.join(': ')}`;
		title.replaceChildren(title.dataset.upTitle, separator(), context);
		up.addIcon(context, /[?&]action=template\.list(&|$)/.test(list_link.getAttribute('href')) ? 'template' : 'host')
			.classList.add('up-title-icon');
	});

	function text(item) {
		const link = item.querySelector('a, span');

		return (link || item).textContent.trim();
	}

	function separator() {
		const node = document.createElement('span');

		node.className = 'up-title-separator';
		node.textContent = '\u2022';

		return node;
	}
})();
