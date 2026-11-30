<?php declare(strict_types = 0);

namespace Modules\BigPicture\Includes;

/**
 * Statistics of a list of problems. No Zabbix API here: everything is computed from the arrays passed in, tested in
 * tests/php/big_picture_test.php.
 *
 * A problem is: [
 *     'eventid' => string, 'triggerid' => string, 'clock' => int, 'severity' => int 0-5,
 *     'r_clock' => int (0 = unresolved), 'closed' => bool (resolved by a user), 'acknowledged' => bool,
 *     'suppressed' => bool, 'symptom' => bool, 'tags' => [['tag' => string, 'value' => string], ...],
 *     'hostids' => [string, ...]
 * ]
 */
class Statistics {

	// Upper limits (seconds, excluded) of the duration bands; the last band has no limit.
	public const DURATION_LIMITS = [60, 600, 3600, 21600, 43200, 86400];

	private const SEVERITY_COUNT = 6;

	// Timeline: the first step that gives at most this number of bars; then days, weeks, months.
	private const TIMELINE_BARS = 60;
	private const DAYS_MAX_SPAN = 7948800;
	// Newest problems of each bar listed on hover (rows of the native problem popups).
	private const TIMELINE_EVENTS = 20;
	private const TIMELINE_STEPS = [60, 300, 600, 900, 1800, 3600, 10800, 21600, 43200];

	public static function events(array $problems): array {
		$counts = ['new' => count($problems), 'resolved' => 0, 'closed' => 0, 'unresolved' => 0, 'acknowledged' => 0,
			'suppressed' => 0, 'symptoms' => 0
		];

		foreach ($problems as $problem) {
			$counts[$problem['r_clock'] != 0 ? 'resolved' : 'unresolved']++;
			$counts['closed'] += (int) ($problem['r_clock'] != 0 && $problem['closed']);
			$counts['acknowledged'] += (int) $problem['acknowledged'];
			$counts['suppressed'] += (int) $problem['suppressed'];
			$counts['symptoms'] += (int) $problem['symptom'];
		}

		return $counts;
	}

	/**
	 * @return array  severity => ['new' => int, 'unresolved' => int]
	 */
	public static function severities(array $problems): array {
		$counts = array_fill(0, self::SEVERITY_COUNT, ['new' => 0, 'unresolved' => 0]);

		foreach ($problems as $problem) {
			$counts[$problem['severity']]['new']++;
			$counts[$problem['severity']]['unresolved'] += (int) ($problem['r_clock'] == 0);
		}

		return $counts;
	}

	/**
	 * @return array  [['hostid', 'count', 'unresolved', 'severity' => highest one], ...], most problems first.
	 */
	public static function topHosts(array $problems, int $limit): array {
		$hosts = [];

		foreach ($problems as $problem) {
			foreach ($problem['hostids'] as $hostid) {
				$hosts[$hostid] ??= ['hostid' => (string) $hostid, 'count' => 0, 'unresolved' => 0, 'severity' => 0];
				$hosts[$hostid]['count']++;
				$hosts[$hostid]['unresolved'] += (int) ($problem['r_clock'] == 0);
				$hosts[$hostid]['severity'] = max($hosts[$hostid]['severity'], $problem['severity']);
			}
		}

		return self::top($hosts, 'hostid', $limit);
	}

	/**
	 * Results of the actions (messages and commands) by name.
	 *
	 * @param array $alerts  [['name' => media type or script, 'status' => ALERT_STATUS_*], ...]
	 *
	 * @return array  [['name', 'sent', 'failed', 'in_progress', 'count'], ...], most used first.
	 */
	public static function actions(array $alerts): array {
		$actions = [];
		// ALERT_STATUS_NOT_SENT, _SENT, _FAILED, _NEW.
		$keys = [0 => 'in_progress', 1 => 'sent', 2 => 'failed', 3 => 'in_progress'];

		foreach ($alerts as $alert) {
			$name = $alert['name'];
			$actions[$name] ??= ['name' => (string) $name, 'sent' => 0, 'failed' => 0, 'in_progress' => 0, 'count' => 0];
			$actions[$name][$keys[$alert['status']] ?? 'in_progress']++;
			$actions[$name]['count']++;
		}

		return self::top($actions, 'name', PHP_INT_MAX);
	}

	/**
	 * Unresolved problems: time passed until now.
	 *
	 * @return array  One ['resolved' => int, 'unresolved' => int] per band.
	 */
	public static function durations(array $problems, int $now): array {
		$bands = array_fill(0, count(self::DURATION_LIMITS) + 1, ['resolved' => 0, 'unresolved' => 0]);

		foreach ($problems as $problem) {
			$duration = ($problem['r_clock'] ?: $now) - $problem['clock'];
			$band = 0;

			while ($band < count(self::DURATION_LIMITS) && $duration >= self::DURATION_LIMITS[$band]) {
				$band++;
			}

			$bands[$band][$problem['r_clock'] != 0 ? 'resolved' : 'unresolved']++;
		}

		return $bands;
	}

	/**
	 * A problem counts once in every group of its hosts; subgroups are not added to the parent group.
	 *
	 * @param array $host_groups  hostid => [groupid => name]
	 *
	 * @return array  ['total' => number of groups, 'items' => [['groupid', 'name', 'count', 'severities'], ...]]
	 */
	public static function hostGroups(array $problems, array $host_groups, int $limit): array {
		$groups = [];

		foreach ($problems as $problem) {
			$names = [];

			foreach ($problem['hostids'] as $hostid) {
				$names += $host_groups[$hostid] ?? [];
			}

			foreach ($names as $groupid => $name) {
				$groups[$groupid] ??= ['groupid' => (string) $groupid, 'name' => $name, 'count' => 0,
					'severities' => array_fill(0, self::SEVERITY_COUNT, 0)
				];
				$groups[$groupid]['count']++;
				$groups[$groupid]['severities'][$problem['severity']]++;
			}
		}

		return ['total' => count($groups), 'items' => self::top($groups, 'name', $limit)];
	}

	/**
	 * @return array  [['triggerid', 'count', 'unresolved'], ...], most frequent first.
	 */
	public static function triggers(array $problems, int $limit): array {
		$triggers = [];

		foreach ($problems as $problem) {
			$triggerid = $problem['triggerid'];
			$triggers[$triggerid] ??= ['triggerid' => (string) $triggerid, 'count' => 0, 'unresolved' => 0];
			$triggers[$triggerid]['count']++;
			$triggers[$triggerid]['unresolved'] += (int) ($problem['r_clock'] == 0);
		}

		return self::top($triggers, 'triggerid', $limit);
	}

	/**
	 * Problems per tag and per tag value (distinct problems: a tag repeated with several values counts once).
	 *
	 * @return array  [['tag', 'count', 'unresolved', 'total' => number of values,
	 *                'values' => [['value', 'count', 'unresolved', 'severity'], ...]]], 'severity' is the highest one of the problems with that value.
	 */
	public static function tags(array $problems, int $limit, int $value_limit): array {
		$tags = [];

		foreach ($problems as $problem) {
			$own = [];

			foreach ($problem['tags'] as $tag) {
				$own[(string) $tag['tag']][(string) $tag['value']] = true;
			}

			foreach ($own as $name => $values) {
				$tags[$name] ??= ['tag' => (string) $name, 'count' => 0, 'unresolved' => 0, 'values' => []];
				$tags[$name]['count']++;
				$tags[$name]['unresolved'] += (int) ($problem['r_clock'] == 0);

				foreach (array_keys($values) as $value) {
					$tags[$name]['values'][$value] ??= ['value' => (string) $value, 'count' => 0, 'unresolved' => 0,
						'severity' => 0
					];
					$item = &$tags[$name]['values'][$value];
					$item['count']++;
					$item['unresolved'] += (int) ($problem['r_clock'] == 0);
					$item['severity'] = max($item['severity'], $problem['severity']);
					unset($item);
				}
			}
		}

		$tags = self::top($tags, 'tag', $limit);

		foreach ($tags as &$tag) {
			$tag['total'] = count($tag['values']);
			$tag['values'] = self::top($tag['values'], 'value', $value_limit);
		}
		unset($tag);

		return $tags;
	}

	/**
	 * Values of one tag.
	 *
	 * @return array  [['value', 'count', 'unresolved', 'severity'], ...]
	 */
	public static function tagValues(array $problems, string $tag): array {
		foreach ($problems as &$problem) {
			$problem['tags'] = array_filter($problem['tags'], static fn(array $row): bool => $row['tag'] === $tag);
		}
		unset($problem);

		$tags = self::tags($problems, 1, PHP_INT_MAX);

		return $tags ? $tags[0]['values'] : [];
	}

	/**
	 * Number of problems per severity along the period.
	 *
	 * @return array  ['step' => seconds|'day'|'week'|'month', 'items' => [['from', 'to', 'severities', 'unresolved', 'eventids'], ...]]
	 *                'eventids': the first ones of the list (newest first).
	 */
	public static function timeline(array $problems, int $from, int $to): array {
		$span = $to - $from;
		$step = $span <= self::DAYS_MAX_SPAN ? 'day' : ($span <= self::DAYS_MAX_SPAN * 6 ? 'week' : 'month');

		foreach (self::TIMELINE_STEPS as $seconds) {
			if ($span / $seconds <= self::TIMELINE_BARS) {
				$step = $seconds;
				break;
			}
		}

		return ['step' => $step, 'items' => self::fillBuckets($problems, $from, $to, $step)];
	}

	/**
	 * Buckets cover the whole period; the first and the last one are cut at its limits.
	 */
	private static function fillBuckets(array $problems, int $from, int $to, $step): array {
		$starts = self::bucketStarts($from, $to, $step);
		$last = count($starts) - 1;
		$buckets = [];

		foreach ($starts as $i => $start) {
			$buckets[] = [
				'from' => max($start, $from),
				'to' => $i < $last ? $starts[$i + 1] - 1 : $to,
				'severities' => array_fill(0, self::SEVERITY_COUNT, 0),
				'unresolved' => 0,
				'eventids' => []
			];
		}

		foreach ($problems as $problem) {
			if ($problem['clock'] < $from || $problem['clock'] > $to) {
				continue;
			}

			// Last bucket that starts at or before the problem.
			$low = 0;
			$high = $last;

			while ($low < $high) {
				$middle = intdiv($low + $high + 1, 2);

				if ($starts[$middle] <= $problem['clock']) {
					$low = $middle;
				}
				else {
					$high = $middle - 1;
				}
			}

			$buckets[$low]['severities'][$problem['severity']]++;
			$buckets[$low]['unresolved'] += (int) ($problem['r_clock'] == 0);

			if (count($buckets[$low]['eventids']) < self::TIMELINE_EVENTS) {
				$buckets[$low]['eventids'][] = $problem['eventid'];
			}
		}

		return $buckets;
	}

	/**
	 * Bucket starts in the time zone of the user: multiples of the step (seconds), or calendar days, weeks, months.
	 */
	private static function bucketStarts(int $from, int $to, $step): array {
		if (is_int($step)) {
			$offset = (int) date('Z', $from);
			$start = intdiv($from + $offset, $step) * $step - $offset;
			$next = static fn(int $time): int => $time + $step;
		}
		else {
			$first = ['day' => 'today', 'week' => 'monday this week 00:00', 'month' => 'first day of this month 00:00'];
			$start = strtotime($first[$step], $from);
			$next = static fn(int $time): int => strtotime('+1 '.$step, $time);
		}

		$starts = [];

		for ($time = $start; $time <= $to || !$starts; $time = $next($time)) {
			$starts[] = $time;
		}

		return $starts;
	}

	// Highest counts first, then natural order by $name.
	private static function top(array $items, string $name, int $limit): array {
		usort($items, static fn(array $a, array $b): int =>
			($b['count'] <=> $a['count']) ?: strnatcasecmp($a[$name], $b[$name])
		);

		return array_slice($items, 0, $limit);
	}
}
