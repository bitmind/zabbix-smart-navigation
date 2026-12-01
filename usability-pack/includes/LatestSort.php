<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Includes;

use CSettingsHelper;
use Manager;

/**
 * Order of the items of Latest data by last value. Numbers before texts (ascending), items without a value always last.
 */
class LatestSort {

	/**
	 * Order of the request: parameter of the URL, added by sort_last_value.js.
	 */
	public static function getOrder(): string {
		return ($_GET['up_sortorder'] ?? '') === ZBX_SORT_DOWN ? ZBX_SORT_DOWN : ZBX_SORT_UP;
	}

	/**
	 * @param array $items  Items with itemid and value_type, any keys (preserved).
	 */
	public static function sort(array $items, string $order): array {
		$history = Manager::History()->getLastValues($items, 1,
			timeUnitToSeconds(CSettingsHelper::get(CSettingsHelper::HISTORY_PERIOD))
		);

		$values = [];

		foreach ($items as $key => $item) {
			$values[$key] = self::getValue((int) $item['value_type'], $history[$item['itemid']][0]['value'] ?? null);
		}

		return array_replace(self::order($values, $order === ZBX_SORT_DOWN), $items);
	}

	/**
	 * @param mixed $value
	 *
	 * @return float|string|null
	 */
	private static function getValue(int $value_type, $value) {
		if ($value === null || $value_type == ITEM_VALUE_TYPE_BINARY) {
			return null;
		}

		return in_array($value_type, [ITEM_VALUE_TYPE_FLOAT, ITEM_VALUE_TYPE_UINT64]) ? (float) $value : (string) $value;
	}

	/**
	 * Sorts the values (float, string, null), keeping the keys; equal values keep their order.
	 */
	private static function order(array $values, bool $descending): array {
		uasort($values, static function ($a, $b) use ($descending): int {
			if ($a === null || $b === null) {
				return ($a === null) <=> ($b === null);
			}

			$result = is_string($a) <=> is_string($b)
				?: (is_string($a) ? strnatcasecmp($a, $b) : $a <=> $b);

			return $descending ? -$result : $result;
		});

		return $values;
	}
}
