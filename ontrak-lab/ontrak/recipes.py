"""Windows product build recipes: what turns media into a guest a scenario can run.

The catalog describes *what a platform is* — which Windows base it needs, what
media the operator must supply, which device profile it presents. That was enough
to plan a range and not enough to build one: every Microsoft server entry ended at
``install: {recipe: manual, builder: manual}``, which is an honest marker that the
build was still a person's afternoon.

A recipe is that afternoon written down. It names the media, the answer file or
script that installs the product, the steps in the order they must happen, and the
probe that proves the build worked. `validate()` is deliberately strict about the
two things that make a recipe trustworthy rather than decorative: every reference
must resolve to something that exists on disk, and every product with a recipe must
have a graded scenario that runs on it.

WHY THE VALIDATOR IS HERE AND NOT IN THE BUILDER
------------------------------------------------
A recipe is data, so the failure it invites is a typo — a filename that no longer
exists, an entry id that the catalog renamed, a scenario that was written and then
deleted. Finding those at build time costs an operator a Windows install and an
hour; finding them at load time costs a message.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

import yaml

RECIPES_DIRNAME = "products"

#: The steps every recipe must have. Not a schema for its own sake: a recipe missing
#: `install` cannot build, and one missing `verify` cannot tell you it worked.
REQUIRED_STEPS = ("install", "verify")


class RecipeError(ValueError):
    """A recipe that would build the wrong thing, or nothing."""


@dataclass(frozen=True)
class Recipe:
    """One product's build, as read from ``products/<id>/recipe.yaml``."""

    id: str
    product: str
    applies_to: tuple[str, ...]
    requires: tuple[str, ...]
    media: tuple[dict[str, Any], ...]
    answer: dict[str, Any]
    steps: tuple[dict[str, Any], ...]
    verify: tuple[str, ...]
    known_limits: tuple[str, ...]
    root: Path
    raw: dict[str, Any] = field(default_factory=dict, repr=False)

    @property
    def step_ids(self) -> tuple[str, ...]:
        return tuple(str(step.get("id", "")) for step in self.steps)

    def answer_paths(self) -> tuple[Path, ...]:
        """Every file the recipe names under ``answer/``, resolved against its directory."""
        paths: list[Path] = []
        for key in ("script", "file"):
            value = self.answer.get(key)
            if value:
                paths.append(self.root / str(value))
        return tuple(paths)

    def media_paths(self) -> tuple[Path, ...]:
        """Media the operator must supply, by the filename the catalog declares.

        A recipe names media by *catalog entry plus filename* rather than by a path,
        because the ISO lives wherever the operator put it — the honest thing to
        check is that the catalog declares such a file at all.
        """
        return tuple(Path(str(entry["filename"])) for entry in self.media if entry.get("filename"))


def _text(value: Any) -> str:
    return "" if value is None else str(value).strip()


def load_recipe(path: Path) -> Recipe:
    """Read one ``recipe.yaml``. Raises :class:`RecipeError` on anything unusable."""
    try:
        raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    except yaml.YAMLError as exc:  # pragma: no cover - PyYAML's message is the point
        raise RecipeError(f"{path}: not valid YAML: {exc}") from exc
    if not isinstance(raw, dict):
        raise RecipeError(f"{path}: a recipe must be a mapping")

    def as_tuple(key: str) -> tuple[str, ...]:
        value = raw.get(key) or []
        if isinstance(value, str):
            value = [value]
        return tuple(_text(item) for item in value if _text(item))

    steps = raw.get("steps") or []
    if not isinstance(steps, list):
        raise RecipeError(f"{path}: steps must be a list")
    answer = raw.get("answer") or {}
    if not isinstance(answer, dict):
        raise RecipeError(f"{path}: answer must be a mapping")
    media = raw.get("media") or []
    if not isinstance(media, list):
        raise RecipeError(f"{path}: media must be a list")

    return Recipe(
        id=_text(raw.get("id")) or path.parent.name,
        product=_text(raw.get("product")),
        applies_to=as_tuple("applies_to"),
        requires=as_tuple("requires"),
        media=tuple(entry for entry in media if isinstance(entry, dict)),
        answer=answer,
        steps=tuple(step for step in steps if isinstance(step, dict)),
        verify=as_tuple("verify"),
        known_limits=as_tuple("known_limits"),
        root=path.parent,
        raw=raw,
    )


class RecipeBook:
    """Every recipe under ``infra/windows/products``, and the questions asked of them."""

    def __init__(self, directory: Path):
        self.directory = Path(directory)
        self._recipes: dict[str, Recipe] | None = None

    def load(self) -> dict[str, Recipe]:
        if self._recipes is not None:
            return self._recipes
        recipes: dict[str, Recipe] = {}
        if self.directory.is_dir():
            for path in sorted(self.directory.glob(f"*/recipe.y*ml")):
                recipe = load_recipe(path)
                if recipe.id in recipes:
                    raise RecipeError(f"{path}: recipe id {recipe.id!r} is used twice")
                recipes[recipe.id] = recipe
        self._recipes = recipes
        return recipes

    def get(self, recipe_id: str) -> Recipe | None:
        return self.load().get(recipe_id)

    def for_entry(self, entry_id: str) -> Recipe | None:
        """The recipe that builds a catalog entry, if one does."""
        for recipe in self.load().values():
            if entry_id in recipe.applies_to:
                return recipe
        return None

    def validate(self, *, catalog=None, scenario_workloads: Iterable[str] = ()) -> list[str]:
        """Every complaint at once — the same shape ``Catalog.validate`` returns.

        ``catalog`` is the loaded :class:`ontrak.catalog.Catalog`, so a recipe is
        checked against the entries it claims to build. ``scenario_workloads`` are the
        workload ids the shipped scenarios name; the 2.1 exit is "each has a build
        recipe and one graded scenario", and only the scenarios can answer the second
        half.
        """
        problems: list[str] = []
        covered: set[str] = set()

        for recipe in self.load().values():
            prefix = f"recipe {recipe.id!r}"
            if not recipe.product:
                problems.append(f"{prefix} needs a product name")
            if not recipe.applies_to:
                problems.append(f"{prefix} must name at least one catalog entry in applies_to")
            if not recipe.verify:
                problems.append(f"{prefix} needs at least one verify probe")

            ids = recipe.step_ids
            for required in REQUIRED_STEPS:
                if required not in ids:
                    problems.append(f"{prefix} is missing the {required!r} step")
            duplicates = {step for step in ids if ids.count(step) > 1}
            if duplicates:
                problems.append(f"{prefix} repeats step id(s) {sorted(duplicates)}")

            for path in recipe.answer_paths():
                if not path.is_file():
                    problems.append(f"{prefix} names {path.relative_to(recipe.root.parent.parent.parent)} which does not exist")
            if not recipe.answer.get("script"):
                problems.append(f"{prefix} needs an answer script")

            if catalog is not None:
                for entry_id in recipe.applies_to:
                    entry = catalog.get(entry_id)
                    if entry is None:
                        problems.append(f"{prefix} applies to unknown catalog entry {entry_id!r}")
                        continue
                    covered.add(entry_id)
                    if entry.install.get("builder") in (None, "", "manual"):
                        problems.append(
                            f"{prefix} covers {entry_id!r} but that entry still says builder: manual"
                        )
                    for requires in recipe.requires:
                        if requires not in entry.requires:
                            problems.append(
                                f"{prefix} requires {requires!r}, which {entry_id!r} does not build on"
                            )

        workloads = {str(item) for item in scenario_workloads}
        for recipe in self.load().values():
            if not (set(recipe.applies_to) & workloads):
                problems.append(
                    f"recipe {recipe.id!r} has no graded scenario naming one of "
                    f"{list(recipe.applies_to)} — the milestone's exit needs one"
                )
        return problems


__all__ = ["RECIPES_DIRNAME", "REQUIRED_STEPS", "Recipe", "RecipeBook", "RecipeError", "load_recipe"]
