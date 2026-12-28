"""The plainer wording stays in step with the library."""
from siklo_knowledge import another_way, articles


def others():
    return another_way.parse(another_way.SOURCE.read_text(encoding="utf-8"))


def test_every_topic_is_there_and_passes_the_rules():
    assert another_way.problems(articles.read_all(), others()) == []


def test_new_numbers_and_lost_advice_are_caught():
    library, text = articles.read_all(), others()
    del text["acne"]
    text["cramps"] = "Cramps ease after 9 days. Heat, gentle movement and rest help many people, and so does sleep."
    text["dizziness"] = text["dizziness"].replace("straight away", "soon")
    found = another_way.problems(library, text)
    assert "acne: not in another_way.md" in found
    assert "cramps: 9 is not in the original" in found
    assert "cramps: the advice to get help is gone" in found
    assert any(p.startswith("dizziness:") and "straight away" in p for p in found)
