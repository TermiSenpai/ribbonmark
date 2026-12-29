-- Works that were imported with something before their chapter 1, such as a cover page, and with some number
-- out of order further on: everything was counted from 1, so "Capítulo 1" was the 2. What goes before is the 0.
-- Only the places change, never a title. The same rule is in `numberChapters`.
WITH `words`(`word`) AS (
	VALUES ('Capítulo'), ('CAPÍTULO'), ('Capitulo'), ('Cap.'), ('Chapter'), ('CHAPTER'), ('Ch.')
),
`numbered` AS (
	SELECT c.`work_id`, c.`sort`,
		c.`title` = w.`word` || ' ' || CAST(c.`sort` - 1 AS integer)
			OR c.`title` GLOB w.`word` || ' ' || CAST(c.`sort` - 1 AS integer) || '[^0-9]*' AS `agrees`
	FROM `chapters` c JOIN `words` w ON c.`title` GLOB w.`word` || ' [0-9]*'
	WHERE c.`removed_at` IS NULL
)
UPDATE `chapters` SET `sort` = `sort` - 1, `number` = CAST(CAST(`sort` - 1 AS integer) AS text)
WHERE `work_id` IN (
	SELECT `work_id` FROM `chapters`
	WHERE `removed_at` IS NULL AND `work_id` NOT IN (SELECT `work_id` FROM `linked_folders`)
	GROUP BY `work_id`
	HAVING min(`sort`) = 1 AND max(`sort`) = count(*) AND sum(`number` <> CAST(CAST(`sort` AS integer) AS text)) = 0
)
AND `work_id` IN (
	SELECT `work_id` FROM `numbered` GROUP BY `work_id` HAVING min(`sort`) > 1 AND sum(`agrees`) * 2 > count(*)
);
