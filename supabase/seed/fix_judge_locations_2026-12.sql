-- One-time cleanup of judge locations entered on the old Ohio-only form.
--
-- Before Oct 29 2026 the judge form asked only for City and County, saved
-- the city as "City, County", and never asked for a state. Migration 01
-- then filled every missing state with OH. So a judge in Little Rock shows
-- as "Little Rock, AR" in Ohio. The form was replaced on Oct 29 and new
-- sign-ups save correctly; this fixes the 39 rows from before that.
--
-- For each row: city becomes just the city, state_code becomes the real
-- state (read from what the judge typed, or from the county they named),
-- and county is cleared so the judges_fill_county trigger works it out
-- again. Rows that cannot be placed keep their state and are listed at
-- the end for a person to check.
--
-- Run once, after Kyla approves. Safe to re-run: it only touches rows
-- whose city still contains a comma and that have no geocode.

begin;

create temporary table _loc_fix (old_city text, new_city text, new_state char(2)) on commit drop;
insert into _loc_fix values
  ('Lone Tree, CO','Lone Tree','CO'),
  ('Hillsboro, Washington','Hillsboro','OR'),          -- Washington County, Oregon
  ('Chicago, Cook','Chicago','IL'),
  ('Chicago, Cook County','Chicago','IL'),
  ('New York, Manhattan','New York','NY'),
  ('Englewood, Arapahoe County','Englewood','CO'),
  ('Las Vegas, NV','Las Vegas','NV'),
  ('Seattle, King','Seattle','WA'),
  ('Little Rock, AR','Little Rock','AR'),
  ('WEST HARRISON, Westchester','West Harrison','NY'),
  ('Fall River, Massachusetts , USA','Fall River','MA'),
  ('Elkridge, Howard county','Elkridge','MD'),
  ('Livermore, US','Livermore','CA'),
  ('Worcester, Worcester County','Worcester','MA'),
  ('McKinney, Collin','McKinney','TX'),
  ('Edison, Middlesex','Edison','NJ'),
  ('Denver, United States','Denver','CO'),
  ('Secaucus, NJ','Secaucus','NJ'),
  ('Lathrop, San Jaoquin','Lathrop','CA'),
  ('Cuyahoga Falls, Ohio','Cuyahoga Falls','OH'),
  ('Boston, MA','Boston','MA'),
  ('dayton, NEW JERSEY','Dayton','NJ'),
  ('Cary, Wake','Cary','NC'),
  ('Pfafftown, USA','Pfafftown','NC'),
  ('Sunnyvale, Santa Clara County','Sunnyvale','CA'),
  ('LAS CRUCES, NM','Las Cruces','NM'),
  ('Atlanta, Fulton','Atlanta','GA'),
  ('San Diego, San Diego County','San Diego','CA'),
  ('Toledo, lucas','Toledo','OH'),
  ('Toledo, OH','Toledo','OH'),
  ('Irvine, CA','Irvine','CA'),
  ('Memphis, Shelby','Memphis','TN'),
  ('Lansing, Ingham','Lansing','MI'),
  ('Lima, OH','Lima','OH');

update public.judges j
   set city = f.new_city, state_code = f.new_state, county = null
  from _loc_fix f
 where j.city = f.old_city
   and j.geocode_source is null;

-- Can't be placed from what was typed: "salem, united states" (Salem is in
-- several states) and "us, us". City is tidied, state left for a person.
update public.judges set city = 'Salem' where city = 'salem, united states' and geocode_source is null;
update public.judges set city = null    where city = 'us, us'               and geocode_source is null;

select id, name, city, state_code from public.judges
 where geocode_source is null and (city is null or city = 'Salem');

commit;
