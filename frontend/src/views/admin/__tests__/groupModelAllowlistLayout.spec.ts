import { mount } from "@vue/test-utils";
import { reactive } from "vue";
import { describe, expect, it, vi } from "vitest";
import GroupModelPublication from "../GroupModelPublication.vue";
import { hydrateModelAllowlistState } from "../groupModelAllowlist";

vi.mock("vue-i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));

describe("groups model allowlist layout", () => {
  it("keeps search and bulk actions outside the scrolling candidates across filtering", async () => {
    const state = reactive(hydrateModelAllowlistState(
      { enabled: true, models: [] },
      Array.from({ length: 40 }, (_, index) => 'model-' + index),
    ));
    const wrapper = mount(GroupModelPublication, {
      props: { state, loading: false, unavailable: false },
      global: { stubs: { Icon: true } },
    });
    const search = wrapper.get('input[type="search"]');
    const bulk = wrapper.get("fieldset");
    const list = wrapper.get('input[type="checkbox"]').element.closest(".overflow-y-auto");
    expect(list).not.toBeNull();
    expect(list?.contains(search.element)).toBe(false);
    expect(list?.contains(bulk.element)).toBe(false);

    await search.setValue("absent");
    expect(bulk.attributes("disabled")).toBeDefined();
    await search.setValue("model-39");
    expect(bulk.attributes("disabled")).toBeUndefined();
    expect(list?.querySelectorAll('input[type="checkbox"]')).toHaveLength(1);
    wrapper.unmount();
  });
});
