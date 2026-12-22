from projects.admin import AddPostsToProjectForm
from tests.unit.test_posts.factories import factory_post


def test_add_posts_form_searches_posts_by_title_or_exact_id(admin_client):
    post = factory_post(title_original="Will the widget work?")
    # Its id contains the first post's id
    factory_post(id=int(f"1{post.pk}"), title_original="Another question")
    attrs = AddPostsToProjectForm().fields["posts"].widget.build_attrs({})

    for term in ("widget", post.pk):
        response = admin_client.get(
            attrs["data-ajax--url"],
            {
                "app_label": attrs["data-app-label"],
                "model_name": attrs["data-model-name"],
                "field_name": attrs["data-field-name"],
                "term": term,
            },
        )
        assert [row["id"] for row in response.json()["results"]] == [str(post.pk)]
