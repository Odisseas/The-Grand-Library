-- Expand The Grand Library taxonomy without changing book records beyond legacy genre normalisation.
-- Safe to run once; rerunning does not duplicate array values or remove custom settings.
begin;

update public.books
set
  subgenres = (
    select coalesce(array_agg(distinct value order by value), '{}'::text[])
    from unnest(coalesce(public.books.subgenres, '{}'::text[]) || array[public.books.genre]) as item(value)
    where nullif(btrim(value), '') is not null
  ),
  genre = 'Fantasy'
where genre in ('Epic Fantasy', 'High Fantasy', 'Dark Fantasy', 'Historical Fantasy', 'Gothic Fantasy', 'Romantasy', 'Science Fantasy', 'Urban Fantasy');

with taxonomy as (
  select $taxonomy${"genres":[{"name":"Fantasy","color":"#5944A6"},{"name":"Science Fiction","color":"#426A91"},{"name":"Historical Fiction","color":"#8A735B"},{"name":"Literary Fiction","color":"#6E657D"},{"name":"Contemporary Fiction","color":"#65717B"},{"name":"Mystery & Thriller","color":"#765B45"},{"name":"Horror","color":"#783B50"},{"name":"Romance","color":"#A65B78"},{"name":"Adventure","color":"#477A78"},{"name":"General Fiction","color":"#68717A"},{"name":"Science","color":"#397A8A"},{"name":"History","color":"#9A7046"},{"name":"Philosophy","color":"#6D668F"},{"name":"Psychology","color":"#4D7890"},{"name":"Medicine & Health","color":"#54836D"},{"name":"Politics & Society","color":"#8A5E4E"},{"name":"Biography & Memoir","color":"#806B55"},{"name":"Economics & Business","color":"#687A4D"},{"name":"Technology & Computing","color":"#456B8A"},{"name":"Religion & Spirituality","color":"#8B775A"},{"name":"Nature & Environment","color":"#56816A"},{"name":"Self-Development","color":"#7A6B8C"},{"name":"Art & Culture","color":"#A06C68"},{"name":"Education & Reference","color":"#6B7886"},{"name":"Travel & Geography","color":"#4D7B83"},{"name":"Poetry & Drama","color":"#876A88"},{"name":"Comics & Graphic Novels","color":"#A06B45"},{"name":"Children & Young Adult","color":"#73865C"}],"subgenres":["Epic Fantasy","High Fantasy","Dark Fantasy","Historical Fantasy","Gothic Fantasy","Romantasy","Sword and Sorcery","Mythic Fantasy","Portal Fantasy","Urban Fantasy","Military Fantasy","Cozy Fantasy","Gaslamp Fantasy","Fairy Tale Retellings","Progression Fantasy","Magical Realism","Science Fantasy","Space Opera","Hard Science Fiction","Cyberpunk","Dystopian Fiction","Post-Apocalyptic Fiction","Time Travel","Alternate History","First Contact","Military Science Fiction","Climate Fiction","Biopunk","Ancient Historical Fiction","Medieval Historical Fiction","Renaissance Fiction","Early Modern Fiction","Victorian Fiction","20th-Century Historical Fiction","War Fiction","Historical Romance","Literary Fiction","Contemporary Fiction","Satire","Social Fiction","Family Saga","Coming-of-Age Fiction","Detective Fiction","Police Procedural","Cosy Mystery","Hardboiled Mystery","Psychological Thriller","Legal Thriller","Political Thriller","Suspense","True Crime","Gothic Horror","Supernatural Horror","Psychological Horror","Cosmic Horror","Folk Horror","Body Horror","Weird Fiction","Contemporary Romance","Fantasy Romance","Paranormal Romance","Romantic Comedy","Romantic Suspense","Survival Adventure","Exploration","Quest Fiction","Biology","Evolutionary Biology","Genetics","Ecology","Physics","Astronomy","Chemistry","Neuroscience","Earth Science","Mathematics","Computer Science","Scientific History","Popular Science","Ancient History","Medieval History","Early Modern History","Modern History","Military History","Social History","Cultural History","Economic History","Intellectual History","Archaeology","Ethics","Political Philosophy","Metaphysics","Epistemology","Logic","Existentialism","Aesthetics","Philosophy of Science","Cognitive Psychology","Social Psychology","Developmental Psychology","Behavioural Psychology","Personality Psychology","Clinical Psychology","Neuropsychology","Psychotherapy","Anatomy & Physiology","Public Health","Nutrition","Medical History","Mental Health","Exercise & Fitness","Political Theory","International Relations","Sociology","Anthropology","Gender Studies","Media Studies","Social Justice","Public Policy","Autobiography","Memoir","Historical Biography","Literary Biography","Personal Finance","Macroeconomics","Microeconomics","Entrepreneurship","Management","Economic Theory","Artificial Intelligence","Programming","Cybersecurity","Internet & Digital Culture","Engineering","Comparative Religion","Theology","Mythology & Folklore","Spiritual Practice","Religious History","Climate Science","Conservation","Zoology","Botany","Natural History","Sustainability","Productivity","Habits & Behaviour Change","Communication","Leadership","Mindfulness","Art History","Architecture","Music","Film & Photography","Teaching & Learning","Study Guides","Reference Works","Language Learning","Travel Writing","Geography","Exploration & Expeditions","Poetry","Classical Drama","Modern Drama","Manga","Graphic Memoir","Superhero Comics","Middle Grade","Young Adult Fantasy","Young Adult Contemporary"],"themes":["Politics","Royalty","Dynasties","Court Intrigue","War","Magic","Dragons","Prophecy","Religion","Mythology","Found Family","Romance","Betrayal","Revenge","Coming of Age","Good vs Evil","Survival","Adventure","Power","Corruption","Justice","Freedom","Oppression","Class & Inequality","Colonialism","Imperialism","Identity","Belonging","Memory","Time","Fate & Free Will","Ethics","Morality","Faith & Doubt","Love","Friendship","Family","Parenthood","Grief","Loss","Trauma","Resilience","Hope","Fear","Ambition","Greed","Sacrifice","Redemption","Forgiveness","Loyalty","Trust","Deception","Secrets","Knowledge","Education","Curiosity","Science","Evolution","Genetics","Natural Selection","Human Behaviour","Consciousness","Intelligence","Technology","Artificial Intelligence","Privacy","Surveillance","Nature","Environment","Climate Change","Biodiversity","Animals","Wilderness","Exploration","War & Conflict","Peace","Revolution","Resistance","Leadership","Nationalism","Migration","Gender & Society","Culture","Tradition","Language","Art","Creativity","Death & Mortality","Isolation","Community","Disability","Mental Health","Addiction","Health","Food","Wealth","Work","Capitalism","Economics","Media","Propaganda","Myth & Storytelling"]}$taxonomy$::jsonb as data
),
current_settings as (
  select id, coalesce(settings, '{}'::jsonb) as settings
  from public.library_settings
  where id = 1
),
merged as (
  select
    current_settings.id,
    jsonb_set(
      jsonb_set(
        jsonb_set(
          current_settings.settings,
          '{genres}',
          (
            select coalesce(jsonb_agg(item order by sort_order), '[]'::jsonb)
            from (
              select value as item, ordinality as sort_order
              from jsonb_array_elements(taxonomy.data->'genres') with ordinality
              union all
              select value as item, 1000 + ordinality as sort_order
              from jsonb_array_elements(coalesce(current_settings.settings->'genres', '[]'::jsonb)) with ordinality
              where coalesce(value->>'name','') not in (
                'Epic Fantasy', 'High Fantasy', 'Dark Fantasy', 'Historical Fantasy', 'Gothic Fantasy', 'Romantasy', 'Science Fantasy', 'Urban Fantasy',
                'Fantasy', 'Science Fiction', 'Historical Fiction', 'Literary Fiction', 'Contemporary Fiction', 'Mystery & Thriller', 'Horror', 'Romance', 'Adventure', 'General Fiction', 'Science', 'History', 'Philosophy', 'Psychology', 'Medicine & Health', 'Politics & Society', 'Biography & Memoir', 'Economics & Business', 'Technology & Computing', 'Religion & Spirituality', 'Nature & Environment', 'Self-Development', 'Art & Culture', 'Education & Reference', 'Travel & Geography', 'Poetry & Drama', 'Comics & Graphic Novels', 'Children & Young Adult'
              )
            ) genre_items
          ),
          true
        ),
        '{subgenres}',
        (
          select coalesce(jsonb_agg(to_jsonb(value) order by value), '[]'::jsonb)
          from (
            select distinct value
            from (
              select jsonb_array_elements_text(coalesce(current_settings.settings->'subgenres','[]'::jsonb)) as value
              union all
              select jsonb_array_elements_text(taxonomy.data->'subgenres') as value
            ) all_subgenres
            where nullif(btrim(value),'') is not null
          ) unique_subgenres
        ),
        true
      ),
      '{themes}',
      (
        select coalesce(jsonb_agg(to_jsonb(value) order by value), '[]'::jsonb)
        from (
          select distinct value
          from (
            select jsonb_array_elements_text(coalesce(current_settings.settings->'themes','[]'::jsonb)) as value
            union all
            select jsonb_array_elements_text(taxonomy.data->'themes') as value
          ) all_themes
          where nullif(btrim(value),'') is not null
        ) unique_themes
      ),
      true
    ) as settings
  from current_settings
  cross join taxonomy
)
update public.library_settings as target
set settings = merged.settings
from merged
where target.id = merged.id;

commit;
