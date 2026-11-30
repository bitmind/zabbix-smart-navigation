<?php
// Big picture: statistics and config.json. Run: php tests/php/big_picture_test.php
namespace {
	date_default_timezone_set('Europe/Rome');

	require __DIR__.'/stubs.php';
	require __DIR__.'/../../big-picture/includes/Statistics.php';
	require __DIR__.'/../../big-picture/actions/BigPictureData.php';

	use Modules\BigPicture\Includes\Statistics;

	$now = strtotime('2026-11-30 12:00:00');

	function problem(array $fields): array {
		return $fields + ['eventid' => '1', 'triggerid' => '10', 'clock' => 0, 'severity' => 3, 'r_clock' => 0,
			'closed' => false, 'acknowledged' => false, 'suppressed' => false, 'symptom' => false, 'tags' => [],
			'hostids' => ['1']
		];
	}

	$problems = [
		problem(['clock' => $now - 30, 'severity' => 4, 'acknowledged' => true,
			'tags' => [['tag' => 'component', 'value' => 'cpu'], ['tag' => '1', 'value' => '2']]
		]),
		problem(['clock' => $now - 7200, 'r_clock' => $now - 7140, 'closed' => true, 'triggerid' => '11',
			'hostids' => ['1', '2'],
			'tags' => [['tag' => 'component', 'value' => 'cpu'], ['tag' => 'component', 'value' => 'memory'],
				['tag' => 'component', 'value' => 'cpu']]
		]),
		problem(['clock' => $now - 100000, 'r_clock' => $now - 13600, 'triggerid' => '11', 'suppressed' => true,
			'symptom' => true, 'hostids' => ['3']
		])
	];

	check('events', Statistics::events($problems), ['new' => 3, 'resolved' => 2, 'closed' => 1, 'unresolved' => 1,
		'acknowledged' => 1, 'suppressed' => 1, 'symptoms' => 1
	]);
	check('severities', [Statistics::severities($problems)[3], Statistics::severities($problems)[4]],
		[['new' => 2, 'unresolved' => 0], ['new' => 1, 'unresolved' => 1]]
	);
	check('top hosts', Statistics::topHosts($problems, 2), [
		['hostid' => '1', 'count' => 2, 'unresolved' => 1, 'severity' => 4],
		['hostid' => '2', 'count' => 1, 'unresolved' => 0, 'severity' => 3]
	]);
	check('no hosts', Statistics::topHosts([], 2), []);

	check('actions: status, order', Statistics::actions([
		['name' => 'Restart', 'status' => 2], ['name' => 'Email', 'status' => 1], ['name' => 'Email', 'status' => 3],
		['name' => 'Email', 'status' => 0]
	]), [
		['name' => 'Email', 'sent' => 1, 'failed' => 0, 'in_progress' => 2, 'count' => 3],
		['name' => 'Restart', 'sent' => 0, 'failed' => 1, 'in_progress' => 0, 'count' => 1]
	]);

	$bands = static fn(array $seconds): array => array_keys(array_filter(Statistics::durations(
		array_map(static fn(int $s): array => problem(['clock' => $now - $s]), $seconds), $now
	), static fn(array $band): bool => $band['unresolved'] > 0));

	check('durations: lower limits belong to the band', $bands([0, 60, 600, 3600, 21600, 43200, 86400]), range(0, 6));
	check('durations: 12-24 hours', $bands([86399]), [5]);
	check('durations: resolved and unresolved', [Statistics::durations($problems, $now)[0],
		Statistics::durations($problems, $now)[1], Statistics::durations($problems, $now)[6]],
		[['resolved' => 0, 'unresolved' => 1], ['resolved' => 1, 'unresolved' => 0], ['resolved' => 1, 'unresolved' => 0]]
	);

	$groups = Statistics::hostGroups($problems, ['1' => ['5' => 'Linux', '6' => 'Linux/Web'], '2' => ['5' => 'Linux'],
		'3' => ['7' => 'Network']
	], 2);
	check('host groups: once per problem, limit, total', [array_column($groups['items'], 'count', 'name'), $groups['total']],
		[['Linux' => 2, 'Linux/Web' => 2], 3]
	);
	check('host groups: severities', $groups['items'][0]['severities'], [0, 0, 0, 1, 1, 0]);
	check('host without readable groups', Statistics::hostGroups($problems, [], 5), ['total' => 0, 'items' => []]);

	check('triggers', Statistics::triggers($problems, 5), [['triggerid' => '11', 'count' => 2, 'unresolved' => 0],
		['triggerid' => '10', 'count' => 1, 'unresolved' => 1]
	]);

	$tags = Statistics::tags($problems, 5, 1);
	check('tags: distinct problems', array_column($tags, 'count', 'tag'), ['component' => 2, 1 => 1]);
	check('tags: unresolved', array_column($tags, 'unresolved'), [1, 1]);
	check('tags: numeric names are strings', [$tags[1]['tag'], $tags[1]['values'][0]['value']], ['1', '2']);
	check('tags: values limited, highest severity', [$tags[0]['total'], $tags[0]['values']],
		[2, [['value' => 'cpu', 'count' => 2, 'unresolved' => 1, 'severity' => 4]]]
	);
	check('values of one tag', array_column(Statistics::tagValues($problems, 'component'), 'count', 'value'),
		['cpu' => 2, 'memory' => 1]
	);
	check('values of a missing tag', Statistics::tagValues($problems, 'Component'), []);

	$step = static function (string $from, string $to): array {
		$data = Statistics::timeline([], strtotime($from), strtotime($to));

		return [$data['step'], count($data['items'])];
	};

	check('1 hour', $step('2026-11-30 10:30:00', '2026-11-30 11:30:00'), [60, 61]);
	check('1 day', $step('2026-11-29 00:00:00', '2026-11-29 23:59:59'), [1800, 48]);
	check('4 days', $step('2026-11-27 00:00:00', '2026-11-30 23:59:59'), [10800, 32]);
	check('30 days', $step('2026-11-01 00:00:00', '2026-11-30 23:59:59'), [43200, 60]);
	check('60 days', $step('2026-10-01 00:00:00', '2026-11-29 23:59:59'), ['day', 60]);
	check('1 year', $step('2026-01-01 00:00:00', '2026-12-31 23:59:59'), ['week', 53]);
	check('3 years', $step('2024-01-01 00:00:00', '2026-12-31 23:59:59'), ['month', 36]);
	check('empty period', $step('2026-11-30 10:00:00', '2026-11-30 10:00:00'), [60, 1]);

	// Clocks go back on 2026-10-25 in Rome.
	$days = (new ReflectionMethod(Statistics::class, 'fillBuckets'))->invoke(null,
		[problem(['clock' => strtotime('2026-10-26 00:00:00')])], strtotime('2026-10-24 06:00:00'),
		strtotime('2026-10-27 12:00:00'), 'day'
	);
	check('days across the daylight saving change', array_map(static fn(array $item): array =>
		[date('m-d H:i:s', $item['from']), date('m-d H:i:s', $item['to']), array_sum($item['severities'])], $days
	), [
		['10-24 06:00:00', '10-24 23:59:59', 0], ['10-25 00:00:00', '10-25 23:59:59', 0],
		['10-26 00:00:00', '10-26 23:59:59', 1], ['10-27 00:00:00', '10-27 12:00:00', 0]
	]);

	$total = static fn(array $items): int => array_sum(array_map('array_sum', array_column($items, 'severities')));
	check('timeline: every problem of the period', $total(Statistics::timeline($problems, $now - 200000, $now)['items']), 3);
	check('timeline: both limits included', $total(Statistics::timeline(
		[problem(['clock' => $now - 3600]), problem(['clock' => $now]), problem(['clock' => $now + 1])], $now - 3600, $now
	)['items']), 2);

	check('timeline: unresolved', array_sum(array_column(Statistics::timeline($problems, $now - 200000, $now)['items'],
		'unresolved'
	)), 1);

	$many = Statistics::timeline(array_map(static fn(int $i): array => problem(['eventid' => (string) $i, 'clock' => $now]),
		range(30, 1)), $now - 60, $now
	)['items'];
	check('timeline: first 20 events of a bar', end($many)['eventids'], array_map('strval', range(30, 11)));

	$read = (new ReflectionClass('Modules\BigPicture\Actions\BigPictureData'))->getMethod('readConfig');
	$defaults = $read->invoke(null, '/nonexistent');
	check('shipped config.json = defaults', $read->invoke(null, __DIR__.'/../../big-picture/config.json'), $defaults);

	$file = tempnam(sys_get_temp_dir(), 'bp');
	file_put_contents($file, "{\n\t// comment\n\t\"component_tag\": \"a//b\", \"top_tags\": \"x\", \"top_triggers\": 0, \"top_host_groups\": 3\n}");
	check('config: wrong types ignored', array_diff_assoc($read->invoke(null, $file), $defaults),
		['component_tag' => 'a//b', 'top_host_groups' => 3]
	);
	unlink($file);

	done();
}
