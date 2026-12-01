<?php declare(strict_types = 0);

namespace Modules\UsabilityPack\Actions;

use CControllerLatestViewRefresh;
use Modules\UsabilityPack\Includes\LatestSort;

/**
 * usabilitypack.latestrefresh: native latest.view.refresh (7.0), sorted by last value.
 */
class UsabilityPackLatestRefresh extends CControllerLatestViewRefresh {

	protected function prepareData(array $filter, $sort_field, $sort_order) {
		$data = parent::prepareData($filter, $sort_field, $sort_order);

		if ($data['items'] && !$this->hasInput('filter_counters')) {
			$data['items'] = LatestSort::sort($data['items'], LatestSort::getOrder());
		}

		return $data;
	}
}
