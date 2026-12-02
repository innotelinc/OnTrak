"""The Windows product recipes, and the honesty they are supposed to enforce.

A recipe is data, so the failure it invites is a typo: a filename that moved, a
catalog entry that was renamed, a scenario somebody wrote and then deleted. Each
test below is one of those, because finding them at build time costs a Windows
install and an hour, and finding them here costs a message.
"""

from __future__ import annotations

import textwrap
from pathlib import Path

import pytest
import yaml

from ontrak.catalog import Catalog
from ontrak.recipes import RecipeBook, RecipeError, load_recipe
from ontrak.scenarios import ScenarioRepository

ROOT = Path(__file__).resolve().parents[1]
RECIPES = ROOT / "infra" / "windows" / "products"


@pytest.fixture()
def catalog(settings) -> Catalog:
    catalog = Catalog(settings.catalog_dir)
    catalog.load()
    return catalog


@pytest.fixture()
def scenario_workloads(settings) -> set[str]:
    repo = ScenarioRepository(settings.scenarios_dir)
    repo.load()
    workloads: set[str] = set()
    for scenario in repo.list():
        workloads.update(scenario.platform_workloads)
    return workloads


def book() -> RecipeBook:
    return RecipeBook(RECIPES)


# --------------------------------------------------------------------------- #
# the shipped recipes
# --------------------------------------------------------------------------- #


def test_the_four_microsoft_products_have_a_recipe():
    loaded = book().load()
    assert set(loaded) == {"exchange2019", "sql2022", "sharepoint2019", "m365-apps"}
    for recipe in loaded.values():
        assert recipe.product, f"{recipe.id} has no product name"
        assert recipe.applies_to, f"{recipe.id} names no catalog entry"
        assert recipe.verify, f"{recipe.id} has no verify probe"
        assert {"install", "verify"} <= set(recipe.step_ids), recipe.id


def test_every_shipped_recipe_is_valid_against_the_catalog(catalog, scenario_workloads):
    assert book().validate(catalog=catalog, scenario_workloads=scenario_workloads) == []


def test_each_recipe_has_a_graded_scenario_on_one_of_its_entries(catalog, scenario_workloads):
    for recipe in book().load().values():
        assert set(recipe.applies_to) & scenario_workloads, (
            f"{recipe.id} has no scenario naming {list(recipe.applies_to)}"
        )


def test_the_covered_entries_no_longer_say_build_it_yourself(catalog):
    for recipe in book().load().values():
        for entry_id in recipe.applies_to:
            entry = catalog.get(entry_id)
            assert entry is not None, entry_id
            assert entry.install.get("builder") not in (None, "", "manual"), entry_id
            assert entry.recipe in {"iso-unattended", "archive-unattended"}, entry_id


def test_answer_files_exist_where_the_recipe_says_they_do():
    for recipe in book().load().values():
        for path in recipe.answer_paths():
            assert path.is_file(), f"{recipe.id} names a missing {path}"
        # The script is the recipe's installation contract; a file without one is a
        # document, not a build.
        assert recipe.answer.get("script"), recipe.id


# --------------------------------------------------------------------------- #
# what validation catches
# --------------------------------------------------------------------------- #


def _write(tmp_path: Path, body: str) -> Path:
    directory = tmp_path / "products" / "probe"
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "answer").mkdir(exist_ok=True)
    (directory / "answer" / "install.ps1").write_text("# install\n", encoding="utf-8")
    path = directory / "recipe.yaml"
    path.write_text(textwrap.dedent(body), encoding="utf-8")
    return tmp_path / "products"


def test_a_missing_answer_file_is_reported_not_ignored(tmp_path):
    recipes_dir = _write(
        tmp_path,
        """
        id: probe
        product: Probe
        applies_to: [sql2022-on-win2022]
        requires: [win2022]
        answer: {script: answer/does-not-exist.ps1}
        steps:
          - {id: install, what: do it, proof: "true"}
          - {id: verify, what: check it, proof: "true"}
        verify: ["true"]
        """,
    )
    problems = RecipeBook(recipes_dir).validate()
    assert any("does-not-exist.ps1" in problem for problem in problems)


def test_a_recipe_covering_a_manual_builder_is_reported(tmp_path):
    recipes_dir = _write(
        tmp_path,
        """
        id: probe
        product: Probe
        applies_to: [exchange2019-on-win2019]
        requires: [win2019]
        answer: {script: answer/install.ps1}
        steps:
          - {id: install, what: do it, proof: "true"}
          - {id: verify, what: check it, proof: "true"}
        verify: ["true"]
        """,
    )
    catalog = Catalog(ROOT / "catalog")
    catalog.load()
    # Pretend the catalog still says "manual" for the entry this recipe claims.
    entries = dict(catalog.entries)
    entry = entries["exchange2019-on-win2019"]
    entries["exchange2019-on-win2019"] = type(entry)(
        **{**entry.__dict__, "install": {"recipe": "manual", "builder": "manual"}}
    )
    catalog.entries = entries
    problems = RecipeBook(recipes_dir).validate(catalog=catalog)
    assert any("builder: manual" in problem for problem in problems)


def test_a_recipe_without_a_scenario_is_reported(tmp_path):
    recipes_dir = _write(
        tmp_path,
        """
        id: probe
        product: Probe
        applies_to: [sql2022-on-win2022]
        requires: [win2022]
        answer: {script: answer/install.ps1}
        steps:
          - {id: install, what: do it, proof: "true"}
          - {id: verify, what: check it, proof: "true"}
        verify: ["true"]
        """,
    )
    problems = RecipeBook(recipes_dir).validate(scenario_workloads={"some-other-workload"})
    assert any("no graded scenario" in problem for problem in problems)


def test_a_missing_required_step_is_reported(tmp_path):
    recipes_dir = _write(
        tmp_path,
        """
        id: probe
        product: Probe
        applies_to: [sql2022-on-win2022]
        requires: [win2022]
        answer: {script: answer/install.ps1}
        steps:
          - {id: install, what: do it, proof: "true"}
        verify: ["true"]
        """,
    )
    problems = RecipeBook(recipes_dir).validate()
    assert any("missing the 'verify' step" in problem for problem in problems)


def test_a_duplicate_recipe_id_is_refused(tmp_path):
    recipes_dir = _write(
        tmp_path,
        """
        id: probe
        product: Probe
        applies_to: [sql2022-on-win2022]
        answer: {script: answer/install.ps1}
        steps: [{id: install, what: x, proof: "true"}, {id: verify, what: y, proof: "true"}]
        verify: ["true"]
        """,
    )
    twin = recipes_dir / "twin"
    twin.mkdir()
    (twin / "recipe.yaml").write_text((recipes_dir / "probe" / "recipe.yaml").read_text(encoding="utf-8"), encoding="utf-8")
    with pytest.raises(RecipeError, match="used twice"):
        RecipeBook(recipes_dir).load()


def test_a_recipe_that_is_not_a_mapping_is_refused(tmp_path):
    path = tmp_path / "recipe.yaml"
    path.write_text("- just\n- a list\n", encoding="utf-8")
    with pytest.raises(RecipeError, match="mapping"):
        load_recipe(path)


def test_media_is_named_by_the_catalog_rather_than_by_path():
    # A recipe must not point at where an operator happens to keep an ISO; it names
    # the entry and the filename the catalog already declares.
    for recipe in book().load().values():
        for entry in recipe.media:
            assert "catalog_entry" in entry
            assert "filename" in entry
            assert "iso" not in entry, "media entries name files, not extensions"
        assert all(not str(path).startswith("/") for path in recipe.media_paths())
