<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Actions;

use CControllerLatestViewData;
use Modules\UsabilityPack\Includes\LatestSort;

/**
 * usabilitypack.latestdata: native latest.view.data (8.0), sorted by last value.
 */
class UsabilityPackLatestData extends CControllerLatestViewData {

	// itemid => position in the page.
	private array $positions = [];

	public function init(): void {
		parent::init();

		// The native token is for the native action. Read only.
		$this->disableCsrfValidation();
	}

	// All the items, before the page is cut.
	protected function paginate(array &$rows, int $page, ?string $sort_order): array {
		$rows = LatestSort::sort($rows, LatestSort::getOrder());
		$paging = parent::paginate($rows, $page, ZBX_SORT_UP);

		$this->positions = array_flip(array_column($rows, 'itemid'));

		return $paging;
	}

	protected function getData(): array {
		$data = parent::getData();

		// The native code sorts the page again.
		usort($data['rows'], fn(array $a, array $b): int =>
			$this->positions[$a[1]['itemid']] <=> $this->positions[$b[1]['itemid']]
		);

		return $data;
	}
}
