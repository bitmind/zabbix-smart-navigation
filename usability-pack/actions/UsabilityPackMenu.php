<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Actions;

use API;
use CCsrfTokenHelper;
use CControllerMenuPopup;
use CControllerResponseData;
use CRoleHelper;
use Throwable;

/**
 * usabilitypack.menu: native data of a context menu (menu.popup); for a trigger, also the items of "Execute items now".
 */
class UsabilityPackMenu extends CControllerMenuPopup {

	protected function doAction() {
		parent::doAction();

		try {
			$output = json_decode($this->getResponse()->getData()['main_block'], true);

			if (is_array($output) && array_key_exists('data', $output) && $output['data']['type'] === 'trigger') {
				$itemids = $this->getExecutableItems(array_column(array_column($output['data']['items'], 'params'), 'itemid'));

				if ($itemids) {
					$output['data']['execute'] = [
						'itemids' => $itemids,
						'csrf_token' => CCsrfTokenHelper::get('item')
					];

					$this->setResponse(new CControllerResponseData(['main_block' => json_encode($output)]));
				}
			}
		}
		catch (Throwable $e) {
			// The native menu is still there.
			error_log('[usability-pack] '.$e->getMessage().' ('.$e->getFile().':'.$e->getLine().')');
		}
	}

	// Same conditions as the native action (item.execute). Dependent items: it executes their master item.
	private function getExecutableItems(array $itemids): array {
		if (!$itemids) {
			return [];
		}

		$items = API::Item()->get([
			'output' => ['itemid', 'type', 'status'],
			'selectHosts' => ['status'],
			'itemids' => $itemids,
			'editable' => !$this->checkAccess(CRoleHelper::ACTIONS_INVOKE_EXECUTE_NOW)
		]);

		return array_column(array_filter($items ?: [], static fn(array $item): bool =>
			in_array($item['type'], checkNowAllowedTypes()) && $item['status'] == ITEM_STATUS_ACTIVE
				&& $item['hosts'][0]['status'] == HOST_STATUS_MONITORED
		), 'itemid');
	}
}
