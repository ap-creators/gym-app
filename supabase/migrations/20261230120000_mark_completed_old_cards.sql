-- «Отметить выполненной» left the weight empty for an exercise of the rebuilt base whose past workouts
-- are recorded on the cards of the base before it. The function filled each set from the last
-- completed working set of the same number on the card of the exercise itself and knew no other card.
-- The app reads such past workouts through the map of old cards (src/lib/exercisePredecessors.js,
-- issues #222 and #225); the server had no copy of it.
--
-- 1. exercise_predecessor_ids: that map as a function, written by scripts/exercise-predecessors-sql.mjs.
--    It is not edited by hand: the map changes in the .js file, and a new migration carries it here.
-- 2. mark_scheduled_workout_completed looks at the card of the exercise and at its old cards. The
--    latest workout wins, and of two cards of one workout the exercise's own. Nothing else changes.

create or replace function public.exercise_predecessor_ids(p_exercise_id uuid)
 returns uuid[]
 language sql
 immutable
 set search_path to ''
as $function$
  select array(select jsonb_array_elements_text('{
    "63ee1d6c-a12c-4fdf-810b-fb2cf72b671b": ["96ae0f56-01f2-486a-b2b8-ed2fa159a32d","b8ca9a0e-8019-407b-8f62-a8ee00f7dce5","65a408dd-0f50-4bf3-badf-5eb7006eefd1"],
    "aa41c095-dab1-4a8b-8033-467d6f19ce96": ["732c683a-744c-4671-9b9b-6a4cd8591d08"],
    "fed6e492-d4a2-4e8e-8974-99d01b334fee": ["88a7eb56-b764-4bce-95c2-2bb1c1f88e8b"],
    "041a73f7-b20c-4cc9-ba9d-714396dfcf9b": ["bfbc3440-16fe-4814-af46-b81223e95820"],
    "a12c7755-8fd0-43e9-ae83-240514e3312b": ["a7e43226-a21b-4c1e-bcfd-e538a12ab971"],
    "1ac406e4-ee9b-4970-b1ae-a4b3ab993ded": ["01d0cbc0-7bf6-4314-b0e6-1dd9e2535ba6","8238b772-ee1d-42b9-a01b-62d534768263","ed3b562e-9a55-4081-b53c-444c7fedff22","78cf5936-a468-49a8-8b67-c9beaf694f0d"],
    "25bff950-4fc5-4796-8443-ff16651ae27c": ["8ef2a7e1-d912-4c4a-be86-2fb1e037b58a","f71dd06f-5103-4d47-8d67-f835c51eb1df"],
    "cc7deabe-7870-457b-9d65-991287cabfa9": ["b3d08bdc-2d28-4a42-9928-f22056771c8e","ca2ec3b9-9402-4c3a-a447-77c4efd5df49"],
    "8b2e655d-10a6-4bde-8e6a-2e72b7ab43d0": ["c4c9339d-e990-4d61-b085-0bb363cbfb8e","19b95dd3-0189-44b2-b7d0-da8190beaac9"],
    "435d3a84-9a70-45ea-ae61-79d26840bbe1": ["cf7873d5-6668-41ac-85e3-94d6a90bafed"],
    "0f119071-2706-4ce7-85ee-0c0166837410": ["6445ea97-27f3-459a-b34f-34aa2e5ee542"],
    "aac62267-6ff9-4213-9304-9cd097f859d7": ["c24a8667-e775-4235-8d9b-27e5460d68a7"],
    "06831b50-6aa8-4353-bd3c-74b4bafcecde": ["f015a526-8c75-42aa-8d88-b45b54063fa4"],
    "2399cb42-a521-4d47-9bb4-9e95b89e15c8": ["45b92dbe-159a-4ef9-a073-8976072f84e9","a41276e5-6479-4e44-bc81-be32a7a4a465"],
    "9d0b5ab5-9371-47c2-9f28-58aedf9c0536": ["1288384d-b1d2-413d-ab17-37f5365c0042"],
    "4b4ecbaf-7e69-46d7-9159-4db919c95cad": ["893127f3-1878-4fca-957f-7d98602d0cf6","6d697014-3d45-4f95-a6eb-c9974424d432"],
    "0de91c17-a98b-40af-b5a4-c8c6809c1a0e": ["7ede4c3e-1fec-4020-bd5d-23259399d85c","afa4ba97-6c40-44da-a705-2b2ea463c7b8"],
    "62fe7c32-4e02-4e53-954b-51543d8b5b14": ["9d259e8b-3af6-4171-8ce7-426a8e335ce1","7687afc8-8085-4c65-9b8b-1094d799ec48"],
    "d726fd8f-0049-4868-ba6d-604992da551e": ["e897d17a-d107-4c91-82d3-f7b5c9193525"],
    "725b648b-88d6-4400-a765-ff9f21186ae5": ["5b2d44ed-aa80-4f71-bba3-d01c6ec48bff"],
    "71bbd105-3517-4cf6-bc63-fe80e93d9e94": ["70d97460-73d4-445e-89cb-ce330ac092fe","fa34377d-37ae-4cb2-b55b-02fafb51d2c8"],
    "961d0a52-1d3d-4c22-aba3-b6dcba2f239b": ["e96395e9-b446-4f48-83be-c779cae898ff","7ec87654-e2cb-4adb-b84a-e5b2a2264513"],
    "5e68ed53-9152-4b9c-a09c-997a7cd359dd": ["f64d23ba-97d8-4ad3-8e1a-b53a39a55c8d"],
    "8e5d4925-4f47-42ed-8dbf-90916bf2b2bf": ["0181b46a-b57b-4053-ac8a-9ad18aaa3af3","7b59d5f3-a9a9-430d-95fd-310ed50545ff","a0ccef8b-eaa4-4305-958d-2d6a8f6e05fa"],
    "212f815a-c87d-42b1-bb06-7814d62eeeb5": ["53f69ab8-b743-4188-a39a-a8b42a059594"],
    "72651a0c-92bf-46e0-ae04-523de8c6d3fd": ["bf0df65b-bddb-445c-a315-a192324d1369"],
    "e1d28d6f-23be-4590-965f-5819db39c3f9": ["ca39c4ec-f2a5-4c36-be17-856865b373c4"],
    "2e261a6d-e1d0-4f64-aab7-492e312ed778": ["fde220a0-bb0f-4286-982b-32eb48215fd9"],
    "95255253-faa9-4eb9-9afd-55035645a672": ["309355a3-93a3-4dbd-b8bc-57581639cb9e"],
    "b657c135-7cd9-4690-95cd-c37ce3c247ea": ["53ed3f17-a1b3-4979-b201-b5f088987a70","100fdc2b-4b80-4a58-ba48-0118574bb32c","ff616a6c-a05f-481d-823e-8ed4ce8566ca","62aaa385-c854-458b-9492-08929f391db3","fc342398-425b-4a82-bf66-9631cbd7e2f9","111b1367-ac45-4fc6-a5a7-215b0e441313","81213516-ad4e-4796-8ac9-c0cc6d2f7001","b29c4737-694e-4dd5-bbed-81fa62bb7eb5","23cb131f-2f20-4a5f-ae7a-2b67469a5fdd"],
    "ce5f4234-b4f8-4cc1-b4bd-16483601aced": ["780acbe2-0a92-4ac8-97ee-51c24b0d27b2","80c634cb-615b-4a59-bba2-d2bc54215edc","95169bdd-015c-4d44-abaa-5988d060f4af","46143312-b44d-4b7d-8ab3-17d79bcac8d5","b3febafa-7acb-4293-ae3d-33dad2856b74","daac0da9-1f22-43dd-9a8c-c218813a8ca0"],
    "ee783c62-845a-4247-bcc7-0fcfde59a46e": ["2e74cb00-485e-444a-8e08-09d64f610423"],
    "ebf99c93-3547-4e58-8e64-25755b4910e7": ["865979b9-b29b-4ad5-b872-49666004bda4"],
    "e8b09d19-8391-482b-a28e-123286f72163": ["f7f081e6-75b8-420e-b0f9-880cd6b05b33","fc78c960-b491-4dd6-8684-31b5439ad3b9"],
    "e46573ae-e78a-4b60-bd9e-36973f367f00": ["57454a7c-cb67-4531-be51-3c03d303b601","ec9bee4a-a5d0-458a-8ae5-ed9916aabe91","20715c96-cfdb-49c9-ba14-7d23fa15d8ef","87d3d4b6-40c4-40cb-9ace-c1201bc20661","d77a3346-2559-4e5b-93b6-c09190d23959"],
    "1ea83835-8d59-44ec-919c-7ab93dd8d209": ["8ca18c1f-3373-4c9b-b711-d49db095c0f1","0c1a29be-2cdd-4aa5-b974-d77249e94fe1"],
    "c8ca1ae2-5005-47bf-86f2-b3b9bb557541": ["904cfc81-dded-4836-9ae4-078e54fe2856","c19019c5-2fc1-4f05-9a37-5c7871bb005b","54b651b5-d9c7-45e7-a93e-95a19aefb150","d39b7e65-dbc4-44bc-a5a5-e2dace904cc2","3ba6da5d-ca00-4621-8f3f-24dc18f5ca03"],
    "a8f3b25c-25ce-4d38-9d01-81bd614eb93a": ["33ca6e15-fa9c-4bfa-81d5-db177137ca04","e2c17dfe-013f-4a76-8a46-d0be0d68eb61","0ac6c0f4-d2a3-4cbd-bcc9-d75d4b4a806a","d62efdc2-0134-4de9-b606-30371b26eadc","2f383da9-4ef2-41f6-97d0-ea4d8230636e"],
    "ba63d3c4-8b59-4209-bbde-a8ea33483184": ["b1260cd8-f54a-499d-831e-7f7619241252","2a95a721-779e-4d6e-a31f-403d2a07e8c9"],
    "be148ff2-9c2a-4c38-a6db-48885c1977dc": ["81c7031f-36d9-4032-a5a1-7a5fb3d90bf6","699d5ed3-927b-463a-8ba1-0192ab5e1198","c93b7b7e-3445-4438-9e53-66926d865331","8506111b-6465-4c2f-880a-40ba6eec06f7"],
    "30d59311-715b-486f-bac4-31eca74ad85b": ["0c2279b6-97f4-4dfa-b936-80dec16a5dfc","0a224fa8-87ed-46d7-bba6-579969733b62","76368e3b-ba45-4101-8c29-e67f132470ae"],
    "615bf032-212e-477c-a4da-ece0e5649fce": ["db73482b-46ac-4350-aa88-e2e5a9e9da6c","daec9e20-cfd8-40e9-95f7-dcbce7e1a67d"],
    "bbc65cec-379a-4460-80ae-bdf4bce9a6fc": ["6a2068cf-dc83-49b9-953b-8b635efc7fdd","a8a18175-927c-49c4-a751-2c36403532e4"],
    "59d4df35-2ce3-4e14-9de8-f1cdcdbe145a": ["5419e744-1443-4aaf-a527-8bb83d68806e"],
    "2cc4cd9b-441f-4b9a-a497-c1aa089cec00": ["70791438-c2e5-46c0-b7d5-e4d6d1385bd3","b86b000d-4b99-4128-b9a4-ccf12fca63e6"],
    "e4cbe484-ae1b-4a75-b43d-f0c03975a021": ["5b19df2e-bddc-4b7b-a535-136c859b20b0","b1c6a43f-c314-41c6-a1cc-323bdd9667d9","7f9a47ab-da94-4c24-a5f6-834f9857c378","cefb02e8-d85a-4482-8000-ab3d540afdb6"],
    "57cc40f1-7cf0-4d49-b00a-ec8cae04bb91": ["3a386dde-c8db-4520-bd79-3e92c697b50f"],
    "8f2d758b-2cf6-45e0-882b-c5415718b2df": ["f395f0d9-58e8-45b3-b275-9af1a5e8c9e6"],
    "ec021b7e-8a57-4971-bbb9-01a1bec95c5e": ["6ef8d5f6-8945-4fca-8dee-39531fc4c828","498c15b9-2688-4cbe-94b5-e4877dd3b51d","72d926b7-c3cc-4695-bea4-020e81ce0839"],
    "ce83799c-2572-4c3f-856c-32dc19e94fdc": ["d73125eb-db5a-45e6-acce-38341c51e94d"],
    "8aef91ee-fee8-4dd1-a123-8f7e1ef75ab8": ["decefed9-baaf-4cfc-b4d5-f1d658c93279","ec73c43f-683c-419a-88ba-df32c60716b8","1343253e-f9e9-44ae-8995-634ce34dd250","4a5893b8-f33c-4468-8353-bdd9f4090a1a"],
    "5543338f-2820-42e9-b7bd-90db65e404de": ["ae53f8e4-3090-43ee-81de-a1408591da36","ec73c43f-683c-419a-88ba-df32c60716b8","1343253e-f9e9-44ae-8995-634ce34dd250","4a5893b8-f33c-4468-8353-bdd9f4090a1a"],
    "e35c917e-add3-4d88-a08a-cb79eb9cd08e": ["476cf8f3-7504-4597-aa15-6e853fe28349","1717d40a-183f-46be-97dd-f9e421f67e2c","81b0c058-7f78-45c8-9b64-64840448b814"],
    "e9fbcdb5-d334-4abc-a5ce-bd8d781e9a62": ["a76529cc-1ebe-40c0-a412-9825fc947cbe","f73a9643-f775-4f0b-9d00-f6f6619191e9","9cf46591-5f7b-4ab6-927d-59506137b516"],
    "9f079f64-4521-4702-9419-4ec9f637b2c7": ["e7f3735c-f45f-4550-a75d-f5f1a60147d6","68cc471b-52e7-476b-b752-247934577217"],
    "31d3f6ee-2f00-43ff-8b30-9581b7c8882a": ["68cc471b-52e7-476b-b752-247934577217"],
    "9cb1c9d9-f1ed-4b95-ac9b-3c83a41eda7b": ["6f95b938-14ed-47e4-80a9-dc59498eae6e","2b61c652-28ee-406c-ad30-fe5e6d4d0745","1a4652ff-ce99-4b65-8fc1-30efe05c5971","b3d70c9e-80c2-477c-8605-e00ca5dab528"],
    "6c20705a-4557-44dd-bf1c-63265b3914df": ["0f22ef83-fb37-4976-ad5a-97695e0b2a8f"],
    "bc193f0a-6ccd-4708-82d9-c7e11053ec27": ["58a0ad59-b73e-497e-85b5-27cf3c90ba52"],
    "7022443e-eef9-40bb-a05f-e6de613aba16": ["fb7023b1-bcad-46df-be0f-ae091b36d154"],
    "75469688-e059-4256-bb66-6cffd0e23d2d": ["45be3c84-b215-4496-8d12-21b2af5cc4dd"],
    "645478be-4742-4ff6-bff2-196a31bdebb3": ["fe18ec6c-ceb9-4c5f-b0ba-4beb2e233fab"],
    "df5c8c30-854e-4d53-b8ff-ab6c00d6ae78": ["363f7463-4cd6-439b-9ab1-a703f87f92cf"],
    "8ce6b396-1704-455e-a286-482587ae5933": ["f0077274-4a85-43b4-835d-c25b4fc53f51","6707f435-70cb-4257-bb83-ba83e7e9b107","a63fd8aa-cd32-41e8-9381-21ef4783be7d","6ecfff7a-2397-47bd-9248-c303113a3ca8"],
    "d47f9af0-3acc-42b1-aa9e-b01c0399bd2f": ["91de8ad1-3d29-48f6-a1af-342f5018baac","a0c69415-6f57-4bb5-8d4e-f253a97c77e9","05d42acb-2d52-4a0b-8c65-7e4830a01edc","e51d1d07-3e09-405f-8848-85925ad88ac4"],
    "8457fac8-93a4-4e4f-b4ea-186486e9cf7a": ["7e99d72b-bd08-40b8-87cd-c2732e01c819","c8bc5dab-7541-4721-864e-9028e4a4ca1a"],
    "a92aab26-0584-4602-aa30-61f4373dc0c7": ["b94f4268-7a1c-42af-a836-549600a56340","e51f8954-8762-429a-995c-a1a067106bb9"],
    "5b49d721-14ce-44e4-af22-54ff0728deec": ["2d2dad05-9fe5-47c2-bddc-91d79a4379ba","5b53a225-c687-43cd-8ba6-3fecc2c9ecd5","41e9df62-ebc4-4842-b3df-a2a4544e3580"],
    "8b156bc2-4c7b-448e-888d-066b79ebf735": ["32d7ee6c-0927-47c8-81e7-46e86ea1f34e"],
    "58df2997-e63f-4da4-bdef-dea2ea54577b": ["d557969c-61e9-4984-9085-76245f25ce17"],
    "63960bab-f73c-4959-9cd5-0fe97c3587b9": ["5f57cbea-2e60-433b-8721-38cc97fa6695"],
    "2c6a7553-660e-4c6a-ab08-9df38a4dc37e": ["f007d7a8-9f92-4765-85da-52d6632556f6"],
    "9848d643-a521-4ffb-867a-a734f08c4841": ["7d59e178-e5bb-410e-ad7a-5af36b17a634","22d5df33-d102-459d-a033-65ae7929c8ee"],
    "067c9d2b-11bf-4352-a992-483ecef70934": ["bce5b9f9-27f0-4cb9-ae3a-b73c67898b7e"],
    "434e6222-7a4e-4e3a-902a-6fa5ffa8a854": ["7d48a731-0376-4924-a050-25f260801a4f","614eea89-2abe-4378-b184-95621dc42c5b"],
    "aa5e6579-f961-4ec5-bbc3-cfcd78cbf704": ["4cf3a433-2e0d-4129-837b-89fdd885ca7f","9d88820e-d16d-462f-924f-b17f714226e1"],
    "dba2a042-2f85-4108-81a6-ccc13955904c": ["fd88d366-6d64-4be1-9805-2c258a3b006a","0e0b8a3b-d8bb-4979-b2d7-c23023da99f5","d31a2c7b-4d95-4874-b86e-5f793837b514"],
    "fe205d46-5928-4548-9327-2ec4f42b93fd": ["6ce1a38f-4b35-42f3-9845-14483131b6da"],
    "68db8a6a-fcc8-4ace-81da-17fd72f6e107": ["7143931d-341e-4fd3-acfd-86b399110220"],
    "2b0a9472-1faa-4242-9700-b331333148a9": ["1d342a1a-0e07-4efa-a8f9-7c6c9cea1bb3","dfe06b3b-92ed-4ce0-b79a-25ab950595d1"],
    "fe8fd663-15eb-42d7-b8b4-e48f204f9e2f": ["82b9fb79-e4f7-492b-bf80-fc9eebab3ed1"],
    "146367ea-0290-42ca-84a7-c23a87624687": ["401ee86e-7d46-41f6-97c1-82a7bc1fa12c"],
    "6a8b9b12-b74f-4e89-9f77-3e6beea1f0a9": ["3fc3f612-c744-44f2-b745-c5202aca4d36"],
    "090f2061-f9c9-48ad-bad7-235f4653c352": ["5ef23999-39cd-42e8-ad2a-2ff39340ebe2"],
    "acb7a835-4930-4d34-b7c8-73a91d835fea": ["9c07e445-0b7e-4e52-8143-357534c8be51"],
    "8f66855b-ea9a-48ad-aeda-c4fcd94db124": ["46ee88c3-19bb-45fa-b330-eaef1a706514","c906474b-e16d-44c9-b6d7-0d8d5465ddd0","4751a50c-6d1e-4e19-953a-7d21da3dbc68"],
    "ce9d7876-2d01-4a19-855d-b8b018376d83": ["6207c718-fe10-4b98-9015-e7af586c59ed"],
    "57225368-be75-4da3-9655-8082f21b893b": ["0bd546b5-298b-440c-9290-f7353d29b5f9","bcc5cf79-444e-4459-a146-34c9129f846b"],
    "851d44d2-41be-4397-beef-21a44eb1c636": ["f8e177fb-c061-47e7-9f1a-d0096f4b66b6"],
    "fbf87c77-5580-4862-b57f-ed5444fd8ca2": ["ba33f146-237d-478c-8e07-e244c85d6939"],
    "554ebfb5-5ac0-4bb7-a7b5-d6d4b6e560c9": ["04c84261-ed7b-4783-bb11-1235a3ad9a20"],
    "da17faa9-222c-43a4-91f7-5048ba0db4c4": ["96981126-525c-4dde-8bb6-52c6c7b62024","12d836eb-7308-43c3-8eec-761cd278e53a"],
    "f638390f-f231-4522-980e-382d6b071890": ["33bb0098-d5d7-48e9-9065-ddf4b3ea78d3","8862f3d3-7a15-4b00-a118-4e94d3a83a82","1472004e-dcb1-4bda-a89a-c10cf73989bd"],
    "71f012e1-dd97-41a8-a2f2-8d0541324db7": ["977b003a-413f-4b98-8dc6-0db379f0d07a","063b8a05-f86f-4b5c-a993-55dad0aedd93"],
    "7c0a5c97-a760-4251-b443-fdabc0012cff": ["ab290a53-c870-4978-8787-fa30d5c27656","1f6f5d74-973b-410b-a518-147c9183ee41","87917236-c87c-47ca-8362-00525cf2fe1a","032976f9-8f04-4d62-904c-a3c299be47cb","b906b65e-1b6e-42a3-a200-7e82095658b3","e69b60db-d9da-4b21-a5c0-3005476f4c21"],
    "bb4e2b97-ad3c-4849-b41d-8aa0f88f52c9": ["8e97cce8-b687-49c2-94cb-54dc774a02e4"],
    "ad5fac7c-1291-4582-9e78-b6c44c5d0dbd": ["2e604bd6-4829-46c5-824b-e2feb8a072fa"],
    "162c401e-efb1-42af-a272-73cbe8a46687": ["38bd0bbb-151c-420f-a9d0-b339aa96660b","af813d84-e026-4388-8a42-19dd19c27d08"],
    "e0aa9efc-f13f-4a7d-b1a2-502706098224": ["036c21c5-1a90-4197-9da8-e12ad2a897ae"],
    "02baa79f-41e9-493e-a157-d4b961e7adde": ["c1f299e8-eb8c-4b9e-9ecf-1d469337f597","070238b7-77e9-46d3-a5ee-f0c5bdeda3e3"],
    "39d274d6-f5a3-49c0-8f63-0131673a83d6": ["0dd82113-6f4f-464a-820d-50a9e61abd7b","ddd045a8-8dc9-4b75-a5f8-720ab192ae97"],
    "f6b80721-f7c4-47ef-9b81-4c23eec05b18": ["8ac61bb5-c04f-4032-a29d-e3ee2b7417b9","d473c6e3-9c11-41b4-814d-c67d24ca11c4","03e4e0aa-5a4f-4178-8414-74ab63bd2d09"],
    "47b012f2-38d2-4ef5-910b-4e41e74d80c5": ["c0542305-6ade-4ff0-81d4-0f0529254c71"],
    "260304bd-d703-4852-a74e-934687cb965f": ["6b05b571-eb62-4084-9fcd-0e22c6a855cf","814a2894-a399-4dc4-8ca7-41162299d303"],
    "15009c01-28df-4e54-a6d8-4dec5004e87b": ["aa7fa8b0-b244-4363-b427-ac91c33e6b64","614d26dc-f4e8-430c-9f8c-436422ab03cb","dda32178-3a20-4914-a8da-0d80cc6b4239","844f65ad-7541-45a6-adda-0e16741f0031"],
    "1ae334f9-e552-4738-bef1-0472b02bf800": ["37816fa5-a8a5-4c0c-b682-6ca56604441c","6924c872-e764-43bf-b1f5-6f39a48f7bdf"],
    "95ad072c-ce53-4fca-b25d-1b46393771b9": ["26ee58df-4a9a-4f4b-92d7-b08b699989e8"],
    "59afe810-f4ea-4c1d-b3cd-77e372d2db7e": ["834ac8fd-0bc4-4c83-ba89-c0f2994a8488"],
    "99e5f9b2-697e-4e75-9acc-e12be0547ba8": ["24350c95-bab9-4d7a-b786-26568958b075"],
    "71543921-4e43-4187-9a13-f1d9952ce4ee": ["9b308ddb-7b89-4adb-ac09-6b61ca3a28d3"],
    "3f886f43-85a8-457f-91c1-04805a7578b9": ["f34494a9-0837-4d5a-85e4-5ba7d8ba5413"],
    "1f85e201-2a3f-48c8-8281-9c8788d9fca6": ["4a16df16-2a7c-4473-ad89-ac5272ee918b"],
    "be8a1ba0-fdfb-45fa-8556-d5b4b618aaa8": ["c038232f-8b71-4c34-aeaa-653aad90fa3e"],
    "78d4eace-03b8-4f80-9810-cc174844338b": ["2939954b-86a4-4b40-83f8-f87013e636a4","09c86bd6-8148-4e34-85bd-c09fcbcf515a","b50ae6ab-2c99-439a-919f-275be82b0c31"],
    "a0cd3fdb-5b3f-438e-8a93-4402eaf5a857": ["26d1c114-07b3-4258-8cca-b160e57c3e4e","97fec42d-315a-4d84-88c7-0f6f887c763c","8941749c-34dc-43bd-8735-e8d9d690fc52","76ccd76e-79e7-4a30-8292-039bc401ecec"],
    "bc202f6a-5b3b-4159-97e8-f72b49b3a01a": ["38d0ee65-70cb-4556-8442-046fcee7485d","6bac52f7-92eb-447f-b8ac-e2fb1cbd3ce8","ce734db5-3b21-4ead-915d-7602ee9ec3cc"],
    "0a1fc86d-7bd8-4f64-aebc-d738f3e55691": ["fd875908-43ea-4404-8039-b9b68fdc3fee","76ccd76e-79e7-4a30-8292-039bc401ecec"],
    "0fef97e9-1f0e-4ab2-9d67-bc75b3a8c9fc": ["c4df3e7f-64e0-450c-9f27-1ee3925e66d1","cf04227a-271d-4a92-adbb-de8724160d4f","2fdfd4fb-f8f7-4456-9132-8fbdecf3737b","b4603161-3d79-43ee-aa32-dfd1559e4131"],
    "8e39b986-b6de-4980-9ff4-ed9dcf7bc6d0": ["77a52bfd-064c-4457-a7d2-20283e05db98","f267480a-6ef4-4ee2-8e8d-b9bb095c9e0f"],
    "8b04ee4d-b57d-4604-8de6-4790e66bab8c": ["a173db4f-3e6c-43cb-b6a1-82c8fe36c778"],
    "39151628-fd9d-44c8-bca6-79d23ece62c0": ["daf2d79f-1765-411c-b3dd-8051eb9d4f3f"],
    "5c3e6181-0be2-40dd-8174-46358d017c09": ["e9d1de0c-9654-4884-91a0-b92680b05126","a266bbb4-6689-484c-ba4b-344adece40ae","365c1c49-169f-4a75-b6bd-38353979d94c"],
    "6dc38167-2915-488b-81aa-784ff96b9873": ["f1145880-1e90-4b4d-b85f-6aed4fa1710d"],
    "b74b2e68-b7e4-4c75-a288-49ad07df8871": ["34d67d39-5f1a-4cd4-8c3b-0f80731f2a7d","3b5250dc-eb8c-4475-858d-999f35c3a799","4e5d7836-3bbe-482c-adbf-52d899093d87","a5beb0c9-78c5-45e6-9e91-460923494531","29c5c16e-61ff-4608-98a7-a00caa4a1453","c147acb2-9908-4490-a616-9f111ba0df41","9797e2a7-c1b5-4ad4-8b5c-7277b057b70e","599e5cd3-7037-436d-b323-7ad3283336fc"],
    "a0e35496-a6f2-470d-b9c0-a2fff567c072": ["5bbfec64-e309-4d4f-8119-a384741419f7"],
    "64576f93-b7f6-4b09-a400-860c79b58abf": ["85ecc2ec-1c0f-469f-89d8-5eced43374a1","a266bbb4-6689-484c-ba4b-344adece40ae","365c1c49-169f-4a75-b6bd-38353979d94c"],
    "114fcb63-709d-4a6a-886e-e60706042320": ["f34494a9-0837-4d5a-85e4-5ba7d8ba5413"],
    "eb1ac0ea-d293-4fca-9f85-fcc29ff9eddf": ["47287ac8-3fcc-4c0b-9cc7-a5bb7e45b5f6"],
    "0ecd7e38-29e4-4726-8926-bf64dfa2cbf7": ["0ee0fc2b-1daf-4432-a394-f8449444016b","0bc34246-f026-481c-92cf-3517011d7195","c31bfb95-6f28-4757-9286-2ab7cc63ade0"],
    "35c3df36-3142-4493-8061-7f9eec0ea565": ["2b54e2dd-f330-4fa6-8afa-a26e51bbbe36","ccc3b61e-2e57-441d-a16a-676a057bfa4d"],
    "c64c46b9-4e34-401d-9fb4-6604225fe3db": ["7b554323-f07d-4df6-94c9-da5842b2dc76"],
    "ebc7a1cf-741e-4add-be4d-553060ae48bb": ["d7443f91-8a38-4f8c-aac3-b3b7297ecbb0","baee6fad-23e4-4786-bddc-34768d2390f6"],
    "9b0a5665-b219-447b-af75-fd01bbd19bb5": ["1197da93-742d-4f82-ae98-3110b6ea04f0"],
    "b4cd7130-ca8a-4580-9f3c-a8be31f55194": ["d117af6f-af63-446f-a0d1-ff6a3e3ae75f","2145a8b3-c2ac-4f9e-befa-7143c9e7d32f","539c0c1b-e596-48f8-883f-48be540d0161","fb21fd16-5ce4-435c-9c64-ef80c415a9e5","1925b545-09de-44a1-bc00-cb153e7b3e4e","411a7f3f-15f6-4143-8d38-f338f5f30374","2ab775ff-cdf0-4aea-85db-0b9f42fde122"],
    "8397ac77-cdb2-4c0e-80c1-26cd961e4d97": ["bc311f12-5548-4677-9a25-fb80dcc09185","d7443f91-8a38-4f8c-aac3-b3b7297ecbb0","baee6fad-23e4-4786-bddc-34768d2390f6"],
    "a050505c-baa0-49b3-8ffa-a78ee04abbe2": ["178229d4-d4fb-4623-936c-74638681863b","7e548b9b-f1d7-437d-a7ce-e15f735a2c69"],
    "7f3ac019-9222-495b-a7e5-9622bf46e021": ["da4bfbba-6df3-4ba8-b8be-f241b3f1b1bb","3351ae18-4fee-4488-b545-461e3a8f3883","11c9632e-015e-47f3-800c-889c3d468a9e","2071bea1-3c86-49b8-8ad8-6ad7c3ad94d9"],
    "c4caf571-bdb1-4196-954a-16f013d69ec1": ["93e3269a-9a13-4801-9866-7fb654d3ad41","4d71f8f0-61fa-47b2-8da8-a66db96ea89a","4714d78f-f25e-4729-8eab-a064d2ef281d","0296273c-1474-4d5e-a1d6-87f4a3e204ab","c2932810-04a3-49a5-b24a-7e574deaddc8"],
    "91bc46b6-edbf-4ad7-9993-b9c83c74c720": ["23a75a8e-1558-4646-9af4-295e6ffb6be8"],
    "12150e9d-f7bd-47ef-b78e-b2e6e01b58f9": ["5488bdfe-fc19-4af0-af42-37e9115505a5"],
    "f4c813a4-d8db-4308-9da6-4c8cf38ebc84": ["226be321-8e3f-4b52-8ce7-8dc024dfddc3","655c9656-ee6f-4a15-ae42-52d6c858d847","41cf4cb9-db2f-4e47-9df2-58da57575e7a","590dd72c-38a1-4802-a0ff-1ac4964f102d","d3a79e28-e250-4e85-9273-95cf5e048490","6baacd74-a3d6-4f29-88da-f1f6f4e9442d"],
    "fc042eb1-f2e1-41e9-8e81-08b004ec7ed6": ["ba92ab87-79df-4f04-bb6f-fcca7369a0f1","3f522dbd-dbbf-4fd9-828a-229e91988619"],
    "0c3c1e8b-9ace-403a-aea8-a819427cb579": ["79f1d5ee-642c-4dd6-971c-97b35f1fa6a4"],
    "99472804-0e07-44de-b7fe-153d7221de1d": ["96dac21c-8758-4711-99f3-753a769ea86e","f18e00ec-587c-49a6-9751-f7522c2aa8c8","303f168e-5ee3-4689-872b-9f3e0aa01219","949fe2d3-0943-4b57-b77f-f0dc6b1c327f","6875fc4f-f322-44b8-8fe9-6a6215a174c0","9521537e-1ac8-4208-91e9-ffba24f1bab7"],
    "eca2ad53-898e-4a11-9d85-89961909233e": ["447b9c6d-f020-4869-bf13-e08678e76cc9","ac1c5d01-ed46-454b-8125-5894ed8b5e45"],
    "8e7ccb91-9404-4cc4-a983-1b3d6387c4a6": ["cd22f3e7-8b88-400d-9a76-8f40fe1c54d5","45b726e2-ce30-4e55-a440-59c97325b902","b61845a8-ca67-4be8-8ec3-8b95ef848618"],
    "e2b62939-fb9d-4a02-b828-e47e25db1a14": ["9f3652f3-37f9-417a-9a0e-1bb1a8e74366"],
    "7805d35a-ab67-4f9e-bc7c-4dd24e08732b": ["33eaade2-3a16-4a49-ac81-94bf83f962f2","a82d6715-d2a7-47ad-9c3a-844368790338","a7af9b46-fecd-4de8-9dae-f1cc394cce70","24056836-a3df-4ed6-beee-fa66fdfc3fd1","1e7c452c-d15a-4f2c-8ca2-15397f761e13"],
    "9bb8fafc-07ae-4039-bcd6-beb490e9e29a": ["1b23f776-e620-4fe9-8cde-481bcbdc4432"],
    "fcd10d29-c577-445a-98e4-bc1a6a93bea4": ["ed8887ad-1bba-4f17-934b-cbb70b8c2475","7b04a94d-9f30-41f8-9fd5-7b55005f114b","ed9a2fba-7cfc-4770-8531-8e5d2bd36d72","043faeb4-7629-4e90-8824-da713a19e76f"],
    "8a22d6d5-6ee7-454b-bf55-e2d03a8bee34": ["47d25e40-8535-45f4-8eac-c4aed6eeaccd"],
    "37ae6cff-1e72-4729-8b3f-e1070c3248b0": ["8f80b8ed-0477-42d5-845d-14279eef7a49","ae928420-b766-411a-96c9-e1d2ed837a1c","3e92f660-8b2c-4bef-9e26-44a1ee4b4c0b","a55c5639-8557-42eb-bba6-77370ab62bf3"],
    "8689d5a1-7e50-4bc2-98e5-346f2e5c985d": ["bbb4e319-c82b-41f4-9755-5e677b6d46af"],
    "964dcfd6-0f29-4855-bb43-bb732aec91ec": ["e1a52172-52a7-4f6e-9de2-ee7a1162e1af","3ea8848b-45ab-41f8-9346-a235b785cd35"],
    "458b1a0f-e03c-467a-b6fa-f92060ea5d85": ["8c089ffa-a495-4cd9-87b9-240ca97beb8b"],
    "0d2c4acf-0ccb-4e5c-bb54-6e5951a02287": ["175cc9a7-d15f-4819-b405-daba022e6a65","2c01023e-7755-4226-b913-b2a3477e6b2d","abb0a0f1-65ae-4e6c-87d0-fb269ccb0a60"],
    "c82b6ab3-6f07-4016-95b9-86d62d81cbbe": ["96abdb21-25dc-426d-b4eb-c0f83e2e9922"],
    "fd210a54-d9ce-4e3b-bd62-28cdfc515ac0": ["8345999a-9619-42d2-9b70-8f66dacae347","e1d4f220-853a-41e1-8a4d-5321c52ba259"],
    "d09c73c0-0b42-4a88-bbd1-403c6a79da7e": ["d00426ef-1828-4ed8-9120-07483882186d"],
    "9b070faa-9279-44ef-a661-aeed21685b24": ["f9f6f283-f16c-4199-90a8-d1d31c662cdc","769fc75c-af11-4d8a-b397-3220318fa7b6","0e40423e-2c48-4dba-ae92-acc162a2a755"],
    "8deedbe9-44f3-4fd3-b083-c742d42966ff": ["db93f828-37bb-492d-b449-48bae1d6a798","20090039-f890-428f-9520-521b9c6b7ce9","60a106d4-71b1-4768-a143-f34384d06177","640e66b5-a8ba-4d4d-ad34-2ee02b43000e","fdfe9a9d-d68a-4a5d-ac56-d1c1ceac945b","34bf65af-0f90-4ce6-8b84-ef9d1e5beb35","1010a4e0-44cb-47ad-a843-e109b0761433","c2779b4b-00e6-4420-82a8-88f96b753ea1","7446da89-d014-4457-a951-a5d77380216c","3fed9208-1bf6-4669-bb11-b75b1bb38814","0ef4fb92-280d-416e-9d69-7b8c86cee52d"],
    "9be54072-2a56-42b5-8798-7dbf1dcf0c4b": ["59bb63ce-da5a-483b-a6c1-0f9f23ccc219"],
    "abc8bed5-6de4-4db6-a431-6038e7feeb68": ["de3a77c5-57c2-415e-875e-e59321dbb030"],
    "a8b7c887-a812-488f-a611-c36d70e95b72": ["f2554351-f6c3-43ec-b9cb-dde0c7e75271","1af0ba6a-e1bc-49e1-bdbc-daeda4282905","5480b9db-1cc1-4afd-bf42-32238dab0700","4a10a3db-91e9-4b1e-9cbd-beef227d2fd6"],
    "aa68e250-e1e8-4ef3-a483-ea0154f834c5": ["8febf6b8-fe5e-4d99-b3ce-8f6502702314","7b8d87c1-c32d-493c-a732-2a8db9849dd6","b9e2476f-4898-41db-b276-3e223ca9a6ba"],
    "7d6a5495-832e-4872-bcce-1906ff34e51a": ["3b7cd8b5-7908-4cea-b5ff-e22961f0075b","8febf6b8-fe5e-4d99-b3ce-8f6502702314","0fbbde40-4e40-4ad1-834a-7e6b3a3ef269","58d5bf73-164f-448a-98f7-5ab20d3e7641","271f5832-6e34-48b7-8051-515be1482a8a","22aeb80a-2353-4288-8732-fdd0cdff14b7","584d26bb-3192-45c1-951b-1cfa8755ba94","10c32c46-99e0-4fe8-beb4-be2d90969a9e","c139d275-8fdc-44c7-b687-e167388c1a9f"],
    "7d7e334d-8f94-4173-b4cf-7c544cae44e1": ["44d8c817-0bf9-40b7-a7cb-eb1c7c40dfa5"],
    "d12f68d2-64fd-4eb3-9572-f0e4ee8366bd": ["55cdb540-b8c4-4fe1-87fe-9bc96edb3f8d","428b8083-c7f6-45b7-b775-daf26d9b570d","f065f984-8eea-48df-821f-6a7f14aa0a50","45d69fd4-c9fd-497b-8897-2ff3245e6733","c5162d2b-b989-4f18-9f51-ecdbb58d2d56","20b17a16-326f-4c39-8cd8-ccf5aa48a3a5","f88506f0-942f-4586-b776-eac628e89d16","ed6e97f3-5a2a-48ba-a392-d7d145e27a33"],
    "45672e97-a7cf-40ad-b088-33b71e4c265a": ["55cdb540-b8c4-4fe1-87fe-9bc96edb3f8d","428b8083-c7f6-45b7-b775-daf26d9b570d","f065f984-8eea-48df-821f-6a7f14aa0a50","45d69fd4-c9fd-497b-8897-2ff3245e6733","c5162d2b-b989-4f18-9f51-ecdbb58d2d56","20b17a16-326f-4c39-8cd8-ccf5aa48a3a5","f88506f0-942f-4586-b776-eac628e89d16","ed6e97f3-5a2a-48ba-a392-d7d145e27a33"],
    "c80a678a-2684-4b83-a301-4d609e7f76c0": ["a76f5752-8e11-452d-bc9e-1e71116259e1","2d86d222-7ce4-4387-9be3-798fca3d8f79"],
    "a0bb26e8-2312-4ef2-b6dd-c50a4dd88efc": ["3aebfa9a-e947-46dd-8d72-59f965884d87","2fea538b-9f01-4c3e-af3c-d64e3903ee0c"],
    "ddd54328-62bc-4458-9e53-5fb07cbd3e80": ["c0cdb52d-b0aa-4c6d-bf26-6e7a321114f4"],
    "f7663cea-86c2-468f-8e90-2251cd7e1b4f": ["44073924-6847-49cc-8cb4-7d86cda50a1c","5bd14c76-a086-4d89-9dfd-9ac536d0e520","52fd7828-d93e-4d81-a5a2-4b93d9faff6d"],
    "2c2f6928-3734-4f78-a4ee-a2d94763d061": ["450e241e-b93a-4b38-afef-0a8f6589c058","476cee73-8ba3-41a1-bdc9-8e15642bc6a5","bdb4fb88-1438-44e0-8077-d5c43127e20a","9c211922-1565-414f-b23a-a149fe61ee28"],
    "69712bc4-761b-4d89-a832-480d58699d61": ["057b4232-4702-4916-bd17-58e46e1df631","bc279907-18f5-4032-8d50-fe730fcc7299"],
    "6205b700-277e-4967-8b09-94fa0ca5c385": ["f07d8c26-c7d5-4f97-9172-edab92a42c52"],
    "f36fb675-04cd-415f-864d-e7f2e1896e11": ["d447e34b-4a8e-4541-9f82-d48801d347d6","c71abe41-fd33-432c-89d2-ca6b99876df7","8e6722b9-d7f9-4fd3-bf8b-c5496c0252ef"],
    "43649514-7c88-4f7d-af58-a108d9d84630": ["37777810-6c11-48d1-8671-f756166a39bf"],
    "8eaf3216-d41a-4225-b046-69df89531c19": ["3a80ece1-6a6c-4add-ae56-ed2dc9041398"],
    "bed53502-2ad6-4188-8cf0-b664bab5586d": ["a14e2f75-cfff-4f9f-a1bf-2b9a5c943db2"]
  }'::jsonb -> p_exercise_id::text)::uuid);
$function$;

revoke all on function public.exercise_predecessor_ids(uuid) from public, anon;
grant execute on function public.exercise_predecessor_ids(uuid) to authenticated;

create or replace function public.mark_scheduled_workout_completed(p_scheduled_workout_id uuid, p_completed_on date default current_date)
 returns uuid
 language plpgsql
 set search_path to ''
as $function$
declare
  v_session uuid;
  v_row record;
  v_previous record;
  v_result_reps integer;
  v_cards uuid[];
begin
  if (select auth.uid()) is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if p_completed_on is null or p_completed_on > current_date then raise exception 'Completion date cannot be in the future' using errcode='22023'; end if;
  -- The authenticated owner can retrospectively complete an already skipped
  -- workout while the program remains active. This update and the subsequent
  -- completion share one transaction, so failures leave the skip unchanged.
  update public.scheduled_workouts sw
     set status='scheduled'
    from public.user_programs up
   where sw.id=p_scheduled_workout_id
     and up.id=sw.user_program_id
     and up.user_id=(select auth.uid())
     and up.status='active'
     and sw.status='skipped';

  -- Uses all existing start-workout guards (ownership, date and single-active-session).
  v_session := public.start_workout(p_scheduled_workout_id);
  for v_row in
    select ps.id, ps.reps, ps.set_number, e.exercise_id, e.exercise_name_snapshot
    from public.performed_sets ps
    join public.workout_session_exercises e on e.id=ps.workout_session_exercise_id
    where e.workout_session_id=v_session
  loop
    -- The card of the exercise and the cards it was recorded on before the base was rebuilt.
    v_cards := array[v_row.exercise_id] || public.exercise_predecessor_ids(v_row.exercise_id);
    select old_set.weight,old_set.reps into v_previous
    from public.performed_sets old_set
    join public.workout_session_exercises old_ex on old_ex.id=old_set.workout_session_exercise_id
    join public.workout_sessions old_ws on old_ws.id=old_ex.workout_session_id
    where old_ws.user_id=(select auth.uid()) and old_ws.status='completed' and old_ws.id<>v_session
      and old_set.set_number=v_row.set_number and old_set.set_type='working' and old_set.completed=true
      and ((v_row.exercise_id is not null and old_ex.exercise_id=any(v_cards))
        or (v_row.exercise_id is null and old_ex.exercise_id is null and old_ex.exercise_name_snapshot=v_row.exercise_name_snapshot))
    order by old_ws.ended_at desc, (old_ex.exercise_id is not distinct from v_row.exercise_id) desc limit 1;
    v_result_reps:=coalesce(v_previous.reps,v_row.reps);
    update public.performed_sets
    set weight=v_previous.weight,reps=v_result_reps,completed=(v_result_reps is not null),
        completed_at=case when v_result_reps is not null then now() else null end
    where id=v_row.id;
    v_previous:=null;
  end loop;
  perform public.complete_workout(v_session);
  update public.workout_sessions set completed_on=p_completed_on where id=v_session and user_id=(select auth.uid());
  return v_session;
end;
$function$;
