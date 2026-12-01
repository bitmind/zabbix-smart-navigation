/*
 * user_action_log: in the tab Media of a user, link to the action log of the user, last 30 days.
 */
(function () {
	'use strict';

	const up = window.UsabilityPack;

	if (document.readyState === 'loading') {
		document.addEventListener('DOMContentLoaded', addLink);
	}
	else {
		addLink();
	}

	function addLink() {
		const list = document.querySelector('#user-form #userMediaFormList');
		const input = document.querySelector('#user-form input[name="userid"]');

		// Not for a new user.
		if (!list || !input || !(Number(input.value) > 0) || !up.canOpen('action=actionlog.list')) {
			return;
		}

		const label = document.createElement('label');
		const link = document.createElement('a');

		label.textContent = up.text('Action log');
		link.href = up.reportUrl('action=actionlog.list', {'filter_userids[]': input.value}, 'now-30d');
		link.textContent = up.text('Show logs');

		const item = document.createElement('li');

		for (const [class_name, node] of [['table-forms-td-left', label], ['table-forms-td-right', link]]) {
			const cell = document.createElement('div');

			cell.className = class_name;
			cell.append(node);
			item.append(cell);
		}

		list.append(item);
	}
})();
